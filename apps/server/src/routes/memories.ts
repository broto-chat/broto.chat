import { teachesManager } from '@broto/engine'
import type { Id } from '@broto/types'
import { z } from 'zod'
import type { RouteContext } from '../http/context'
import { body, ofWs, RequestError } from '../http/request'
import { listAcceptingOld } from '../http/schemas'

export function memoriesRoutes({
  w,
  db,
  avisa,
  motor,
  visao,
  exige,
  exigeFalar,
  requireMaintain,
}: RouteContext) {
  const writableAgent = (c: Parameters<typeof exige>[0], agentId: Id) => {
    const agent = ofWs(db.agent(agentId), c.get('workspace'))
    if (!visao(c).ve(agent.id)) throw new RequestError(404, 'Not found.')
    exigeFalar(c, agent)
    if (teachesManager(db, c.get('workspace'), agent.id)) exige(c, 'workspace.ajustes')
    return agent
  }

  w.post('/agents/:id/memory/organize', async (c) => {
    exige(c, 'agentes.editar')
    const a = writableAgent(c, c.req.param('id'))
    const r = await motor.curateMemory(a.id, true)
    if (!r) throw new RequestError(400, "{agent}'s memory is turned off in Access.", { agent: a.nome })
    return c.json(r)
  })

  w.get('/agents/:id/memories', (c) => {
    const a = ofWs(db.agent(c.req.param('id')), c.get('workspace'))
    if (!visao(c).ve(a.id)) throw new RequestError(404, 'Not found.')
    return c.json(db.memories(a.id))
  })

  w.post('/agents/:id/memories', async (c) => {
    const ws = c.get('workspace')
    exige(c, 'memoria.revisar')
    const a = writableAgent(c, c.req.param('id'))
    const b = await body(c, z.object({ texto: z.string().trim().min(1).max(500) }))
    const m = db.createMemory({
      workspaceId: ws.id,
      agenteId: a.id,
      texto: b.texto,
      origem: 'person',
      createdBy: c.get('pessoa').id,
    })
    avisa(ws.id, { tipo: 'memoria', memoria: m })
    return c.json(m, 201)
  })

  w.patch('/memories/:id', async (c) => {
    exige(c, 'memoria.revisar')
    const ws = c.get('workspace')
    const m = ofWs(db.memory(c.req.param('id')), ws)
    requireMaintain(c, m, writableAgent(c, m.agenteId))
    const b = await body(
      c,
      z.object({
        texto: z.string().trim().min(1).max(500).optional(),
        estado: listAcceptingOld('memories.state', ['active', 'suggested']).optional(),
      }),
    )
    const fresh = db.updateMemory(m.id, b)
    if (fresh) avisa(ws.id, { tipo: 'memoria', memoria: fresh })
    return c.json(fresh)
  })

  w.delete('/memories/:id', (c) => {
    exige(c, 'memoria.revisar')
    const ws = c.get('workspace')
    const m = ofWs(db.memory(c.req.param('id')), ws)
    requireMaintain(c, m, writableAgent(c, m.agenteId))
    db.deleteMemory(m.id)
    db.register({
      workspaceId: ws.id,
      tipo: 'memoria.apagada',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Deleted a memory of ${db.agent(m.agenteId)?.nome ?? 'agente'}`,
      dados: { texto: m.texto },
    })
    avisa(ws.id, { tipo: 'memoria', memoria: m, removida: true })
    return c.json({ ok: true })
  })
}
