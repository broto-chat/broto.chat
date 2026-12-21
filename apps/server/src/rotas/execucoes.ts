import { ErroHabilidade } from '@broto/motor'
import { redige } from '@broto/tipos'
import { z } from 'zod'
import type { Contexto } from '../http/contexto'
import { esquemaHabilidade } from '../http/esquemas'
import { corpo, doWs, ErroPedido } from '../http/pedido'

export function rotas({ w, db, avisa, motor, leitor, visao, doEscopo }: Contexto) {
  w.get('/execucoes', (c) => {
    const estados = c.req.query('estados')?.split(',').filter(Boolean) as never
    const lista = db.execucoes(c.get('workspace').id, { ...(estados ? { estados } : {}), limite: 100 })
    return c.json(doEscopo(c, lista, (e) => e.agenteId).map(leitor(c).execucao))
  })

  w.get('/execucoes/:id/detalhe', (c) => {
    const e = doWs(db.execucao(c.req.param('id')), c.get('workspace'))
    if (!visao(c).ve(e.agenteId)) throw new ErroPedido(404, 'Not found.')
    if (!leitor(c).trabalho(e)) throw new ErroPedido(404, 'Not found.')
    return c.json({
      execucao: e,
      eventos: db.eventosDaExecucao(e.id),
      efeitos: db.efeitosDaExecucao(e.id),
      delegacoes: db.delegacoesDaOrigem(e.id),
      origem: e.delegacaoId ? db.delegacao(e.delegacaoId) : null,
    })
  })

  w.post('/execucoes/:id/habilidade', async (c) => {
    const ws = c.get('workspace')
    const e = doWs(db.execucao(c.req.param('id')), ws)
    if (!visao(c).ve(e.agenteId) || !leitor(c).trabalho(e)) throw new ErroPedido(404, 'Not found.')
    const b = await corpo(
      c,
      z.object({
        nome: esquemaHabilidade.shape.nome,
        titulo: z.string().trim().min(1).max(120).optional(),
        descricao: z.string().trim().max(300).default(''),
      }),
    )
    if (db.habilidadePorNome(ws.id, b.nome, true))
      throw new ErroPedido(409, 'The skill /{name} already exists.', { name: b.nome })
    let r: ReturnType<typeof motor.rascunhoDeHabilidade>
    try {
      r = motor.rascunhoDeHabilidade(e.id)
    } catch (err) {
      if (err instanceof ErroHabilidade) throw new ErroPedido(400, err.message)
      throw err
    }
    const h = db.propoeHabilidade({
      workspaceId: ws.id,
      nome: b.nome,
      titulo: redige(b.titulo ?? r.titulo),
      descricao: redige(b.descricao),
      instrucao: r.instrucao,
    })
    db.registra({
      workspaceId: ws.id,
      tipo: 'habilidade.da_execucao',
      atorTipo: 'pessoa',
      atorId: c.get('pessoa').id,
      resumo: `Salvou uma execução como habilidade proposta /${b.nome}`,
      dados: { habilidadeId: h.id, ...r.origem },
    })
    avisa(ws.id, { tipo: 'habilidade', habilidade: h })
    return c.json({ habilidade: h, passos: r.passos.length, origem: r.origem }, 201)
  })

  w.post('/execucoes/:id/parar', (c) => {
    const e = doWs(db.execucao(c.req.param('id')), c.get('workspace'))
    if (!visao(c).ve(e.agenteId) || !leitor(c).trabalho(e)) throw new ErroPedido(404, 'Not found.')
    return c.json(motor.para(e.id))
  })
}
