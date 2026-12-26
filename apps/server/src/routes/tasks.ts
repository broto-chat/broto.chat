import { teachesManager } from '@broto/engine'
import { canWorkOnTask, type Id, type Task } from '@broto/types'
import { z } from 'zod'
import type { RouteContext } from '../http/context'
import { body, ofWs, RequestError } from '../http/request'
import { listAcceptingOld } from '../http/schemas'

type Request = Parameters<RouteContext['exige']>[0]

export function tasksRoutes({
  w,
  db,
  avisa,
  motor,
  visao,
  doEscopo,
  exige,
  exigeFalar,
  exigeNoCanal,
  contexto,
}: RouteContext) {
  const usableAgent = (c: Request, agentId: Id | null) => {
    exige(c, 'rotinas.criar')
    if (!agentId) return
    const agent = ofWs(db.agent(agentId), c.get('workspace'))
    if (!visao(c).ve(agent.id)) throw new RequestError(404, 'Not found.')
    exigeFalar(c, agent)
  }
  const workableTask = (c: Request, taskId: Id) => {
    const task = ofWs(db.task(taskId), c.get('workspace'))
    usableAgent(c, task.agenteId)
    return task
  }
  const speakingForAnother = (c: Request, task: Task, agentId: Id | null) => {
    if (!agentId) return
    const me = c.get('pessoa').id
    const running = db
      .runs(c.get('workspace').id, {
        estados: ['queued', 'running', 'waiting'],
        limite: Number.MAX_SAFE_INTEGER,
      })
      .some((run) => run.tarefaId === task.id && run.pessoaId !== me)
    if (task.criadaPor === me && !running) return
    if (teachesManager(db, c.get('workspace'), agentId)) exige(c, 'workspace.ajustes')
  }
  const startConversation = (c: Request, task: Task) => {
    const conversation = task.conversaId ? db.conversation(task.conversaId) : null
    if (!conversation || !db.participates(conversation.id, c.get('pessoa').id)) return null
    exigeNoCanal(c, conversation, 'chamar')
    return conversation
  }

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
    usableAgent(c, b.agenteId)
    const t = db.createTask({ workspaceId: ws.id, ...b, criadaPor: c.get('pessoa').id })
    avisa(ws.id, { tipo: 'tarefa', tarefa: t })
    return c.json(t, 201)
  })

  w.patch('/tasks/:id', async (c) => {
    const ws = c.get('workspace')
    const t = workableTask(c, c.req.param('id'))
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
    if (b.agenteId) usableAgent(c, b.agenteId)
    if (b.titulo !== undefined || b.descricao !== undefined || b.agenteId)
      speakingForAnother(c, t, b.agenteId ?? t.agenteId)
    const fresh = db.updateTask(t.id, b)
    if (fresh) avisa(ws.id, { tipo: 'tarefa', tarefa: fresh })
    return c.json(fresh)
  })

  w.post('/tasks/:id/comments', async (c) => {
    const ws = c.get('workspace')
    const t = workableTask(c, c.req.param('id'))
    speakingForAnother(c, t, t.agenteId)
    const b = await body(c, z.object({ texto: z.string().trim().min(1).max(5000) }))
    const fresh = db.commentTask(t.id, { autorTipo: 'person', autorId: c.get('pessoa').id, texto: b.texto })
    if (fresh) avisa(ws.id, { tipo: 'tarefa', tarefa: fresh })
    return c.json(fresh, 201)
  })

  w.post('/tasks/archive-done', (c) => {
    exige(c, 'rotinas.criar')
    const ws = c.get('workspace')
    const done = db.tasks(ws.id).filter((x) => x.estado === 'done' && !x.arquivada)
    const mine = doEscopo(c, done, (x) => x.agenteId).filter((x) =>
      canWorkOnTask(c.get('pessoa').id, x.agenteId ? db.agent(x.agenteId) : null, contexto(c)),
    )
    for (const t of mine) {
      const x = db.updateTask(t.id, { arquivada: true })
      if (x) avisa(ws.id, { tipo: 'tarefa', tarefa: x })
    }
    return c.json({ ok: true })
  })

  w.delete('/tasks/:id', (c) => {
    const t = workableTask(c, c.req.param('id'))
    db.deleteTask(t.id)
    return c.json({ ok: true })
  })

  w.post('/tasks/:id/start', (c) => {
    const ws = c.get('workspace')
    const t = workableTask(c, c.req.param('id'))
    if (!t.agenteId) throw new RequestError(400, 'Pick an agent for the task.')
    const a = ofWs(db.agent(t.agenteId), ws)
    const conversation = startConversation(c, t) ?? motor.direct(ws.id, c.get('pessoa').id, a)
    const e = db.createRun({
      workspaceId: ws.id,
      agenteId: a.id,
      conversaId: conversation.id,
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
