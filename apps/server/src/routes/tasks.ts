import { z } from 'zod'
import type { RouteContext } from '../http/context'
import { body, ofWs, RequestError } from '../http/request'
import { listAcceptingOld } from '../http/schemas'

export function tasksRoutes({ w, db, avisa, motor, doEscopo, exige }: RouteContext) {
  w.get('/tasks', (c) => c.json(doEscopo(c, db.tasks(c.get('workspace').id), (t) => t.agenteId)))

  w.post('/tasks', async (c) => {
    const ws = c.get('workspace')
    exige(c, 'rotinas.criar')
    const b = await body(
      c,
      z.object({
        titulo: z.string().trim().min(1).max(200),
        descricao: z.string().max(10_000).default(''),
        agenteId: z.string().nullable().default(null),
        prazo: z.number().int().positive().nullable().default(null),
        prioridade: listAcceptingOld('tasks.priority', ['low', 'normal', 'high']).default('normal'),
      }),
    )
    if (b.agenteId) ofWs(db.agent(b.agenteId), ws)
    const t = db.createTask({ workspaceId: ws.id, ...b, criadaPor: c.get('pessoa').id })
    avisa(ws.id, { tipo: 'tarefa', tarefa: t })
    return c.json(t, 201)
  })

  w.patch('/tasks/:id', async (c) => {
    const ws = c.get('workspace')
    const t = ofWs(db.task(c.req.param('id')), ws)
    const b = await body(
      c,
      z.object({
        titulo: z.string().trim().min(1).max(200).optional(),
        descricao: z.string().max(10_000).optional(),
        estado: listAcceptingOld('tasks.state', ['todo', 'doing', 'review', 'done']).optional(),
        agenteId: z.string().nullable().optional(),
        prazo: z.number().int().positive().nullable().optional(),
        prioridade: listAcceptingOld('tasks.priority', ['low', 'normal', 'high']).optional(),
        arquivada: z.boolean().optional(),
        continuar: z.boolean().optional(),
      }),
    )
    if (b.agenteId) ofWs(db.agent(b.agenteId), ws)
    const fresh = db.updateTask(t.id, b)
    if (fresh) avisa(ws.id, { tipo: 'tarefa', tarefa: fresh })
    return c.json(fresh)
  })

  w.post('/tasks/:id/comments', async (c) => {
    const ws = c.get('workspace')
    const t = ofWs(db.task(c.req.param('id')), ws)
    const b = await body(c, z.object({ texto: z.string().trim().min(1).max(5000) }))
    const fresh = db.commentTask(t.id, { autorTipo: 'person', autorId: c.get('pessoa').id, texto: b.texto })
    if (fresh) avisa(ws.id, { tipo: 'tarefa', tarefa: fresh })
    return c.json(fresh, 201)
  })

  w.post('/tasks/archive-done', (c) => {
    const ws = c.get('workspace')
    const done = db.tasks(ws.id).filter((x) => x.estado === 'done' && !x.arquivada)
    for (const t of doEscopo(c, done, (x) => x.agenteId)) {
      const x = db.updateTask(t.id, { arquivada: true })
      if (x) avisa(ws.id, { tipo: 'tarefa', tarefa: x })
    }
    return c.json({ ok: true })
  })

  w.delete('/tasks/:id', (c) => {
    const t = ofWs(db.task(c.req.param('id')), c.get('workspace'))
    db.deleteTask(t.id)
    return c.json({ ok: true })
  })

  w.post('/tasks/:id/start', (c) => {
    const ws = c.get('workspace')
    const t = ofWs(db.task(c.req.param('id')), ws)
    if (!t.agenteId) throw new RequestError(400, 'Pick an agent for the task.')
    const a = ofWs(db.agent(t.agenteId), ws)
    const conversation = t.conversaId
      ? db.conversation(t.conversaId)
      : motor.direct(ws.id, c.get('pessoa').id, a)
    const e = db.createRun({
      workspaceId: ws.id,
      agenteId: a.id,
      conversaId: conversation?.id ?? null,
      tarefaId: t.id,
      pessoaId: c.get('pessoa').id,
      pedido: `Tarefa #${t.numero}: ${t.titulo}${t.descricao ? `\n\n${t.descricao}` : ''}`,
      titulo: t.titulo,
    })
    const fresh = db.updateTask(t.id, { estado: 'doing', voltas: 0 })
    if (fresh) avisa(ws.id, { tipo: 'tarefa', tarefa: fresh })
    motor.enqueue(e)
    return c.json(e, 201)
  })
}
