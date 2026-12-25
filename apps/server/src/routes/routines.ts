import { proxima, routineLimit, routineLimitAfterEdit, teachesManager, valida } from '@broto/engine'
import { githubWhen, readGithubWhen } from '@broto/types'
import { z } from 'zod'
import type { RouteContext } from '../http/context'
import { requestLanguage } from '../http/language'
import { body, ofWs, RequestError } from '../http/request'
import { listAcceptingOld, triggerToken, withDescription, withoutSecret } from '../http/schemas'

export function routinesRoutes({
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
  exigeFalar,
}: RouteContext) {
  const usableAgent = (c: Parameters<typeof exige>[0], agentId: string) => {
    exige(c, 'rotinas.criar')
    const agent = ofWs(db.agent(agentId), c.get('workspace'))
    if (!visao(c).ve(agent.id)) throw new RequestError(404, 'Not found.')
    exigeFalar(c, agent)
    if (teachesManager(db, c.get('workspace'), agent.id)) exige(c, 'workspace.ajustes')
  }
  const editableRoutine = (c: Parameters<typeof exige>[0], routineId: string) => {
    const routine = ofWs(db.routine(routineId), c.get('workspace'))
    usableAgent(c, routine.agenteId)
    return routine
  }
  const changeableRoutine = (c: Parameters<typeof exige>[0], routineId: string) => {
    const routine = editableRoutine(c, routineId)
    if (routine.stoppedAt) exige(c, 'workspace.ajustes')
    return routine
  }

  w.get('/routines', (c) => {
    const ws = c.get('workspace').id
    return c.json(
      doEscopo(c, db.routines(ws), (r) => r.agenteId).map((r) => {
        const f = r.gatilho === 'github' ? readGithubWhen(r.quando) : null
        const notice = f ? avisoRotinaGithub(r, f.repo) : ''
        return { ...withDescription(r, requestLanguage(c)), ...(notice ? { aviso: notice } : {}) }
      }),
    )
  })

  w.post('/routines', async (c) => {
    const ws = c.get('workspace')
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
    let githubFilter = ''
    if (b.gatilho === 'github') {
      try {
        githubFilter = githubWhen(b.evento, b.repo)
      } catch (error) {
        throw new RequestError(400, 'GitHub routine: {reason}.', { reason: error as Error })
      }
    }
    usableAgent(c, b.agenteId)
    if (b.conversaId) conversaVisivel(c, b.conversaId)
    const webhook = b.gatilho === 'webhook'
    const { evento: _event, repo: _repo, ...dados } = b
    const r = db.createRoutine({
      workspaceId: ws.id,
      ...dados,
      limitedTo: routineLimit(db, ws, c.get('pessoa').id, b.agenteId),
      quando: webhook ? 'webhook' : githubFilter || b.quando,
      token: webhook ? triggerToken() : null,
      tokenBy: c.get('pessoa').id,
      proximaEm: webhook || githubFilter ? null : proxima(b.quando, Date.now(), ws.ajustes.fuso),
    })
    avisa(ws.id, { tipo: 'rotina', rotina: withoutSecret(r) })
    return c.json(
      {
        ...withDescription(withoutSecret(r), requestLanguage(c)),
        url: r.token ? `${cfg.PUBLIC_URL}/api/trigger/${r.token}` : null,
      },
      201,
    )
  })

  w.patch('/routines/:id', async (c) => {
    const ws = c.get('workspace')
    const r = changeableRoutine(c, c.req.param('id'))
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
    const when = b.quando ?? r.quando
    if (r.stoppedAt && b.ativa && r.quando === 'once' && (r.proximaEm ?? 0) <= Date.now())
      throw new RequestError(409, 'Its time has passed.')
    const recalculate = (b.quando || b.ativa) && when !== 'once' && r.gatilho === 'schedule'
    const fresh = db.updateRoutine(r.id, {
      ...b,
      ...routineLimitAfterEdit(db, ws, c.get('pessoa').id, r, b),
      ...(r.stoppedAt && b.ativa
        ? {
            limitedTo: c.get('pessoa').id,
            stoppedAt: null,
            trustedSource: false,
            ...(r.conversaId && db.participates(r.conversaId, c.get('pessoa').id)
              ? {}
              : { conversaId: motor.direct(ws.id, c.get('pessoa').id, ofWs(db.agent(r.agenteId), ws)).id }),
          }
        : {}),
      ...(recalculate ? { proximaEm: proxima(when, Date.now(), ws.ajustes.fuso) } : {}),
    })
    if (fresh) avisa(ws.id, { tipo: 'rotina', rotina: withoutSecret(fresh) })
    return c.json(fresh && withDescription(withoutSecret(fresh), requestLanguage(c)))
  })

  w.post('/routines/:id/trust', async (c) => {
    const ws = c.get('workspace')
    exige(c, 'rotinas.criar')
    const r = ofWs(db.routine(c.req.param('id')), ws)
    if (!visao(c).ve(r.agenteId)) throw new RequestError(404, 'Not found.')
    if (!leitor(c).decide(r.agenteId))
      throw new RequestError(403, 'Only who can approve for this agent can do this.')
    if (teachesManager(db, ws, r.agenteId)) exige(c, 'workspace.ajustes')
    if (r.stoppedAt) exige(c, 'workspace.ajustes')
    if (r.gatilho === 'schedule') throw new RequestError(400, 'A scheduled routine gets no outside text.')
    const { trusted } = await body(c, z.object({ trusted: z.boolean() }))
    const fresh = db.updateRoutine(r.id, { trustedSource: trusted })
    if (!fresh) throw new RequestError(404, 'Not found.')
    db.register({
      workspaceId: ws.id,
      tipo: trusted ? 'rotina.liberada' : 'rotina.travada',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: trusted
        ? `Marked the source of the routine ${r.nome} as their own system`
        : `Removed the own system mark from the routine ${r.nome}`,
      dados: { rotinaId: r.id, agenteId: r.agenteId },
    })
    avisa(ws.id, { tipo: 'rotina', rotina: withoutSecret(fresh) })
    return c.json(withDescription(withoutSecret(fresh), requestLanguage(c)))
  })

  w.post('/routines/:id/new-url', (c) => {
    const ws = c.get('workspace')
    const r = changeableRoutine(c, c.req.param('id'))
    if (r.gatilho !== 'webhook') throw new RequestError(400, 'Only a webhook routine has an address.')
    const person = c.get('pessoa').id
    const limit = routineLimit(db, c.get('workspace'), person, r.agenteId)
    if (limit && limit !== r.limitedTo) db.updateRoutine(r.id, { limitedTo: limit, trustedSource: false })
    const fresh = db.swapRoutineToken(r.id, triggerToken(), person)
    if (!fresh) throw new RequestError(404, 'Not found.')
    avisa(ws.id, { tipo: 'rotina', rotina: withoutSecret(fresh) })
    return c.json({
      ...withDescription(withoutSecret(fresh), requestLanguage(c)),
      url: `${cfg.PUBLIC_URL}/api/trigger/${fresh.token}`,
    })
  })

  w.get('/routines/:id/runs', (c) => {
    const ws = c.get('workspace')
    const r = ofWs(db.routine(c.req.param('id')), ws)
    if (!visao(c).ve(r.agenteId)) throw new RequestError(404, 'Not found.')
    return c.json(db.runs(ws.id, { rotinaId: r.id, limite: 30 }).map(leitor(c).execucao))
  })

  w.post('/routines/:id/run', (c) => {
    const r = changeableRoutine(c, c.req.param('id'))
    if (r.stoppedAt) throw new RequestError(409, 'Turn this routine back on before running it.')
    const d = motor.fireRoutine(r, r.gatilho === 'schedule' ? '' : '(teste manual, sem dados)')
    if (!d) throw new RequestError(400, "This routine's agent is paused or no longer exists.")
    return c.json({ ok: true })
  })

  w.delete('/routines/:id', (c) => {
    const r = changeableRoutine(c, c.req.param('id'))
    for (const run of db.deleteRoutine(r.id)) avisa(r.workspaceId, { tipo: 'execucao', execucao: run })
    return c.json({ ok: true })
  })
}
