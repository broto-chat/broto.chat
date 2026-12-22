import { proxima, valida } from '@broto/motor'
import { leQuandoGithub, quandoGithub } from '@broto/tipos'
import { z } from 'zod'
import type { Contexto } from '../http/contexto'
import { comDescricao, enumeraAceitandoAntigo, semSegredo, tokenDeGatilho } from '../http/esquemas'
import { corpo, doWs, ErroPedido } from '../http/pedido'

export function rotas({
  w,
  cfg,
  db,
  avisa,
  motor,
  avisoRotinaGithub,
  leitor,
  visao,
  doEscopo,
  exige,
  conversaVisivel,
}: Contexto) {
  w.get('/routines', (c) => {
    const ws = c.get('workspace').id
    return c.json(
      doEscopo(c, db.rotinas(ws), (r) => r.agenteId).map((r) => {
        const f = r.gatilho === 'github' ? leQuandoGithub(r.quando) : null
        const aviso = f ? avisoRotinaGithub(r, f.repo) : ''
        return { ...comDescricao(r), ...(aviso ? { aviso } : {}) }
      }),
    )
  })

  w.post('/routines', async (c) => {
    const ws = c.get('workspace')
    exige(c, 'rotinas.criar')
    const b = await corpo(
      c,
      z.object({
        agenteId: z.string(),
        nome: z.string().trim().min(1).max(120),
        gatilho: enumeraAceitandoAntigo('routines.trigger_type', ['schedule', 'webhook', 'github']).default(
          'schedule',
        ),
        quando: z.string().trim().default(''),
        instrucao: z.string().trim().min(1).max(10_000),
        conversaId: z.string().nullable().default(null),
        evento: z.string().max(40).default(''),
        repo: z.string().trim().max(200).default(''),
      }),
    )
    if (b.gatilho === 'schedule' && valida(b.quando) !== null)
      throw new ErroPedido(400, 'invalid cron expression: use 5 fields, like 0 9 * * 1-5')
    let filtroGithub = ''
    if (b.gatilho === 'github') {
      try {
        filtroGithub = quandoGithub(b.evento, b.repo)
      } catch (erro) {
        throw new ErroPedido(400, 'GitHub routine: {reason}.', { reason: erro as Error })
      }
    }
    doWs(db.agente(b.agenteId), ws)
    if (b.conversaId) conversaVisivel(c, b.conversaId)
    const webhook = b.gatilho === 'webhook'
    const { evento: _evento, repo: _repo, ...dados } = b
    const r = db.criaRotina({
      workspaceId: ws.id,
      ...dados,
      quando: webhook ? 'webhook' : filtroGithub || b.quando,
      token: webhook ? tokenDeGatilho() : null,
      proximaEm: webhook || filtroGithub ? null : proxima(b.quando, Date.now(), ws.ajustes.fuso),
    })
    avisa(ws.id, { tipo: 'rotina', rotina: semSegredo(r) })
    return c.json(
      { ...comDescricao(semSegredo(r)), url: r.token ? `${cfg.PUBLIC_URL}/api/trigger/${r.token}` : null },
      201,
    )
  })

  w.patch('/routines/:id', async (c) => {
    const ws = c.get('workspace')
    const r = doWs(db.rotina(c.req.param('id')), ws)
    const b = await corpo(
      c,
      z.object({
        nome: z.string().trim().min(1).max(120).optional(),
        quando: z
          .string()
          .trim()
          .refine((q) => valida(q) === null, 'invalid cron expression')
          .optional(),
        instrucao: z.string().trim().min(1).max(10_000).optional(),
        ativa: z.boolean().optional(),
      }),
    )
    if (b.quando && r.gatilho === 'webhook') throw new ErroPedido(400, 'A webhook routine has no schedule.')
    if (b.quando && r.gatilho === 'github') throw new ErroPedido(400, 'A GitHub routine has no schedule.')
    const quando = b.quando ?? r.quando
    const recalcula = (b.quando || b.ativa) && quando !== 'once' && r.gatilho === 'schedule'
    const nova = db.atualizaRotina(r.id, {
      ...b,
      ...(recalcula ? { proximaEm: proxima(quando, Date.now(), ws.ajustes.fuso) } : {}),
    })
    if (nova) avisa(ws.id, { tipo: 'rotina', rotina: nova })
    return c.json(nova && comDescricao(nova))
  })

  w.post('/routines/:id/new-url', (c) => {
    const ws = c.get('workspace')
    const r = doWs(db.rotina(c.req.param('id')), ws)
    if (!visao(c).ve(r.agenteId)) throw new ErroPedido(404, 'Not found.')
    if (r.gatilho !== 'webhook') throw new ErroPedido(400, 'Only a webhook routine has an address.')
    const nova = db.trocaTokenDaRotina(r.id, tokenDeGatilho())
    if (!nova) throw new ErroPedido(404, 'Not found.')
    avisa(ws.id, { tipo: 'rotina', rotina: semSegredo(nova) })
    return c.json({ ...comDescricao(semSegredo(nova)), url: `${cfg.PUBLIC_URL}/api/trigger/${nova.token}` })
  })

  w.get('/routines/:id/runs', (c) => {
    const ws = c.get('workspace')
    const r = doWs(db.rotina(c.req.param('id')), ws)
    if (!visao(c).ve(r.agenteId)) throw new ErroPedido(404, 'Not found.')
    return c.json(db.execucoes(ws.id, { rotinaId: r.id, limite: 30 }).map(leitor(c).execucao))
  })

  w.post('/routines/:id/run', (c) => {
    const ws = c.get('workspace')
    const r = doWs(db.rotina(c.req.param('id')), ws)
    const d = motor.disparaRotina(r, r.gatilho === 'schedule' ? '' : '(teste manual, sem dados)')
    if (!d) throw new ErroPedido(400, "This routine's agent is paused or no longer exists.")
    return c.json({ ok: true })
  })

  w.delete('/routines/:id', (c) => {
    const r = doWs(db.rotina(c.req.param('id')), c.get('workspace'))
    db.apagaRotina(r.id)
    return c.json({ ok: true })
  })
}
