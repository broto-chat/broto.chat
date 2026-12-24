import { proxima, valida } from '@broto/engine'
import { githubWhen, readGithubWhen } from '@broto/types'
import { z } from 'zod'
import type { RouteContext } from '../http/context'
import { body, ofWs, RequestError } from '../http/request'
import { listAcceptingOld, triggerToken, withDescription, withoutSecret } from '../http/schemas'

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
}: RouteContext) {
  w.get('/routines', (c) => {
    const ws = c.get('workspace').id
    return c.json(
      doEscopo(c, db.routines(ws), (r) => r.agenteId).map((r) => {
        const f = r.gatilho === 'github' ? readGithubWhen(r.quando) : null
        const aviso = f ? avisoRotinaGithub(r, f.repo) : ''
        return { ...withDescription(r), ...(aviso ? { aviso } : {}) }
      }),
    )
  })

  w.post('/routines', async (c) => {
    const ws = c.get('workspace')
    exige(c, 'rotinas.criar')
    const b = await body(
      c,
      z.object({
        agenteId: z.string(),
        nome: z.string().trim().min(1).max(120),
        gatilho: listAcceptingOld('routines.trigger_type', ['schedule', 'webhook', 'github']).default(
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
      throw new RequestError(400, 'invalid cron expression: use 5 fields, like 0 9 * * 1-5')
    let filtroGithub = ''
    if (b.gatilho === 'github') {
      try {
        filtroGithub = githubWhen(b.evento, b.repo)
      } catch (erro) {
        throw new RequestError(400, 'GitHub routine: {reason}.', { reason: erro as Error })
      }
    }
    ofWs(db.agent(b.agenteId), ws)
    if (b.conversaId) conversaVisivel(c, b.conversaId)
    const webhook = b.gatilho === 'webhook'
    const { evento: _evento, repo: _repo, ...dados } = b
    const r = db.createRoutine({
      workspaceId: ws.id,
      ...dados,
      quando: webhook ? 'webhook' : filtroGithub || b.quando,
      token: webhook ? triggerToken() : null,
      proximaEm: webhook || filtroGithub ? null : proxima(b.quando, Date.now(), ws.ajustes.fuso),
    })
    avisa(ws.id, { tipo: 'rotina', rotina: withoutSecret(r) })
    return c.json(
      {
        ...withDescription(withoutSecret(r)),
        url: r.token ? `${cfg.PUBLIC_URL}/api/trigger/${r.token}` : null,
      },
      201,
    )
  })

  w.patch('/routines/:id', async (c) => {
    const ws = c.get('workspace')
    const r = ofWs(db.routine(c.req.param('id')), ws)
    const b = await body(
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
    if (b.quando && r.gatilho === 'webhook') throw new RequestError(400, 'A webhook routine has no schedule.')
    if (b.quando && r.gatilho === 'github') throw new RequestError(400, 'A GitHub routine has no schedule.')
    const quando = b.quando ?? r.quando
    const recalcula = (b.quando || b.ativa) && quando !== 'once' && r.gatilho === 'schedule'
    const nova = db.updateRoutine(r.id, {
      ...b,
      ...(recalcula ? { proximaEm: proxima(quando, Date.now(), ws.ajustes.fuso) } : {}),
    })
    if (nova) avisa(ws.id, { tipo: 'rotina', rotina: nova })
    return c.json(nova && withDescription(nova))
  })

  w.post('/routines/:id/new-url', (c) => {
    const ws = c.get('workspace')
    const r = ofWs(db.routine(c.req.param('id')), ws)
    if (!visao(c).ve(r.agenteId)) throw new RequestError(404, 'Not found.')
    if (r.gatilho !== 'webhook') throw new RequestError(400, 'Only a webhook routine has an address.')
    const nova = db.swapRoutineToken(r.id, triggerToken())
    if (!nova) throw new RequestError(404, 'Not found.')
    avisa(ws.id, { tipo: 'rotina', rotina: withoutSecret(nova) })
    return c.json({
      ...withDescription(withoutSecret(nova)),
      url: `${cfg.PUBLIC_URL}/api/trigger/${nova.token}`,
    })
  })

  w.get('/routines/:id/runs', (c) => {
    const ws = c.get('workspace')
    const r = ofWs(db.routine(c.req.param('id')), ws)
    if (!visao(c).ve(r.agenteId)) throw new RequestError(404, 'Not found.')
    return c.json(db.runs(ws.id, { rotinaId: r.id, limite: 30 }).map(leitor(c).execucao))
  })

  w.post('/routines/:id/run', (c) => {
    const ws = c.get('workspace')
    const r = ofWs(db.routine(c.req.param('id')), ws)
    const d = motor.fireRoutine(r, r.gatilho === 'schedule' ? '' : '(teste manual, sem dados)')
    if (!d) throw new RequestError(400, "This routine's agent is paused or no longer exists.")
    return c.json({ ok: true })
  })

  w.delete('/routines/:id', (c) => {
    const r = ofWs(db.routine(c.req.param('id')), c.get('workspace'))
    db.deleteRoutine(r.id)
    return c.json({ ok: true })
  })
}
