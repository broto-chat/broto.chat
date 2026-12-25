import { ErroHabilidade } from '@broto/engine'
import { canAskAgain, redact, runStatesFilter } from '@broto/types'
import { z } from 'zod'
import type { RouteContext } from '../http/context'
import { body, ofWs, RequestError } from '../http/request'
import { skillSchema } from '../http/schemas'

export function runsRoutes({
  w,
  db,
  avisa,
  motor,
  leitor,
  visao,
  doEscopo,
  conversaVisivel,
  exigeNoCanal,
  exigeFalar,
}: RouteContext) {
  w.get('/runs', (c) => {
    const states = runStatesFilter(c.req.query('estados'))
    if (states?.length === 0) return c.json([])
    const list = db.runs(c.get('workspace').id, { ...(states ? { estados: states } : {}), limite: 100 })
    return c.json(doEscopo(c, list, (e) => e.agenteId).map(leitor(c).execucao))
  })

  w.get('/runs/:id/detail', (c) => {
    const e = ofWs(db.getRun(c.req.param('id')), c.get('workspace'))
    if (!visao(c).ve(e.agenteId)) throw new RequestError(404, 'Not found.')
    if (!leitor(c).trabalho(e)) throw new RequestError(404, 'Not found.')
    return c.json({
      execucao: e,
      eventos: db.runEvents(e.id),
      efeitos: db.runEffects(e.id),
      delegacoes: db.originDelegations(e.id),
      origem: e.delegacaoId ? db.delegation(e.delegacaoId) : null,
    })
  })

  w.post('/runs/:id/skill', async (c) => {
    const ws = c.get('workspace')
    const e = ofWs(db.getRun(c.req.param('id')), ws)
    if (!visao(c).ve(e.agenteId) || !leitor(c).trabalho(e)) throw new RequestError(404, 'Not found.')
    const b = await body(
      c,
      z.object({
        nome: skillSchema.shape.nome,
        titulo: z.string().trim().min(1).max(120).optional(),
        descricao: z.string().trim().max(300).default(''),
      }),
    )
    if (db.skillByName(ws.id, b.nome, true))
      throw new RequestError(409, 'The skill /{name} already exists.', { name: b.nome })
    let r: ReturnType<typeof motor.skillDraft>
    try {
      r = motor.skillDraft(e.id)
    } catch (err) {
      if (err instanceof ErroHabilidade) throw RequestError.from(400, err)
      throw err
    }
    const h = db.proposeSkill({
      workspaceId: ws.id,
      nome: b.nome,
      titulo: redact(b.titulo ?? r.titulo),
      descricao: redact(b.descricao),
      instrucao: r.instrucao,
    })
    db.register({
      workspaceId: ws.id,
      tipo: 'habilidade.da_execucao',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Saved a run as the proposed skill /${b.nome}`,
      dados: { habilidadeId: h.id, ...r.origem },
    })
    avisa(ws.id, { tipo: 'habilidade', habilidade: h })
    return c.json({ habilidade: h, passos: r.passos.length, origem: r.origem }, 201)
  })

  w.post('/runs/:id/stop', (c) => {
    const e = ofWs(db.getRun(c.req.param('id')), c.get('workspace'))
    if (!visao(c).ve(e.agenteId) || !leitor(c).trabalho(e)) throw new RequestError(404, 'Not found.')
    return c.json(motor.target(e.id, c.get('pessoa').id))
  })

  w.post('/runs/:id/again', (c) => {
    const ws = c.get('workspace')
    const e = ofWs(db.getRun(c.req.param('id')), ws)
    if (!visao(c).ve(e.agenteId) || !leitor(c).trabalho(e)) throw new RequestError(404, 'Not found.')
    if (!['stopped', 'ready', 'failed'].includes(e.estado) || !e.conversaId || !canAskAgain(e))
      throw new RequestError(400, 'There is no request to redo.')
    if (e.pessoaId !== c.get('pessoa').id)
      throw new RequestError(403, 'Only the person who made this request can ask again.')
    const a = db.agent(e.agenteId)
    if (!a || a.arquivado) throw new RequestError(400, 'No agent to redo.')
    const conversation = conversaVisivel(c, e.conversaId)
    if (conversation.arquivada)
      throw new RequestError(409, 'This channel is archived. Unarchive it to write.')
    exigeNoCanal(c, conversation, 'enviar')
    if (conversation.tipo === 'channel') exigeNoCanal(c, conversation, 'chamar')
    exigeFalar(c, a)
    const stopped = e.estado === 'stopped'
    const line = stopped
      ? db.stoppedMessage(conversation.id, e.id)
      : db.unansweredMessage(conversation.id, e.id)
    const part =
      line?.partes.find((p) => p.tipo === (stopped ? 'stopped' : 'unanswered')) ??
      line?.partes.find((p) => p.tipo === 'error' && p.codigo === 'falha_do_provedor' && p.runId === e.id)
    if (!line || (part?.tipo !== 'stopped' && part?.tipo !== 'unanswered' && part?.tipo !== 'error'))
      throw new RequestError(400, 'There is no request to redo.')
    if (part.asked) throw new RequestError(409, 'This request was already asked again.')
    const again = db.createRun({
      workspaceId: ws.id,
      agenteId: a.id,
      conversaId: e.conversaId,
      threadId: e.threadId,
      pessoaId: c.get('pessoa').id,
      pedido: e.pedido,
      titulo: e.titulo,
    })
    const marked = db.updateMessage(line.id, {
      partes: line.partes.map((p) => (p === part ? { ...part, asked: true } : p)),
    })
    if (marked) avisa(ws.id, { tipo: 'mensagem-alterada', conversaId: conversation.id, mensagem: marked })
    // Empty still carries the actions already taken; null carries none.
    const delivered =
      part.tipo === 'unanswered' ? (part.cut ? line.texto : '') : part.tipo === 'error' ? '' : null
    motor.carryOver(e, again, delivered)
    motor.enqueue(again)
    return c.json(again, 201)
  })
}
