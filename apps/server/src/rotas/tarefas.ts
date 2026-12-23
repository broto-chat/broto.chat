import { z } from 'zod'
import type { Contexto } from '../http/contexto'
import { enumeraAceitandoAntigo } from '../http/esquemas'
import { corpo, doWs, ErroPedido } from '../http/pedido'

export function rotas({ w, db, avisa, motor, doEscopo, exige }: Contexto) {
  w.get('/tasks', (c) => c.json(doEscopo(c, db.tarefas(c.get('workspace').id), (t) => t.agenteId)))

  w.post('/tasks', async (c) => {
    const ws = c.get('workspace')
    exige(c, 'rotinas.criar')
    const b = await corpo(
      c,
      z.object({
        titulo: z.string().trim().min(1).max(200),
        descricao: z.string().max(10_000).default(''),
        agenteId: z.string().nullable().default(null),
        prazo: z.number().int().positive().nullable().default(null),
        prioridade: enumeraAceitandoAntigo('tasks.priority', ['low', 'normal', 'high']).default('normal'),
      }),
    )
    if (b.agenteId) doWs(db.agente(b.agenteId), ws)
    const t = db.criaTarefa({ workspaceId: ws.id, ...b, criadaPor: c.get('pessoa').id })
    avisa(ws.id, { tipo: 'tarefa', tarefa: t })
    return c.json(t, 201)
  })

  w.patch('/tasks/:id', async (c) => {
    const ws = c.get('workspace')
    const t = doWs(db.tarefa(c.req.param('id')), ws)
    const b = await corpo(
      c,
      z.object({
        titulo: z.string().trim().min(1).max(200).optional(),
        descricao: z.string().max(10_000).optional(),
        estado: enumeraAceitandoAntigo('tasks.state', ['todo', 'doing', 'review', 'done']).optional(),
        agenteId: z.string().nullable().optional(),
        prazo: z.number().int().positive().nullable().optional(),
        prioridade: enumeraAceitandoAntigo('tasks.priority', ['low', 'normal', 'high']).optional(),
        arquivada: z.boolean().optional(),
        continuar: z.boolean().optional(),
      }),
    )
    if (b.agenteId) doWs(db.agente(b.agenteId), ws)
    const nova = db.atualizaTarefa(t.id, b)
    if (nova) avisa(ws.id, { tipo: 'tarefa', tarefa: nova })
    return c.json(nova)
  })

  w.post('/tasks/:id/comments', async (c) => {
    const ws = c.get('workspace')
    const t = doWs(db.tarefa(c.req.param('id')), ws)
    const b = await corpo(c, z.object({ texto: z.string().trim().min(1).max(5000) }))
    const nova = db.comentaTarefa(t.id, { autorTipo: 'person', autorId: c.get('pessoa').id, texto: b.texto })
    if (nova) avisa(ws.id, { tipo: 'tarefa', tarefa: nova })
    return c.json(nova, 201)
  })

  w.post('/tasks/archive-done', (c) => {
    const ws = c.get('workspace')
    const feitas = db.tarefas(ws.id).filter((x) => x.estado === 'done' && !x.arquivada)
    for (const t of doEscopo(c, feitas, (x) => x.agenteId)) {
      const x = db.atualizaTarefa(t.id, { arquivada: true })
      if (x) avisa(ws.id, { tipo: 'tarefa', tarefa: x })
    }
    return c.json({ ok: true })
  })

  w.delete('/tasks/:id', (c) => {
    const t = doWs(db.tarefa(c.req.param('id')), c.get('workspace'))
    db.apagaTarefa(t.id)
    return c.json({ ok: true })
  })

  w.post('/tasks/:id/start', (c) => {
    const ws = c.get('workspace')
    const t = doWs(db.tarefa(c.req.param('id')), ws)
    if (!t.agenteId) throw new ErroPedido(400, 'Pick an agent for the task.')
    const a = doWs(db.agente(t.agenteId), ws)
    const conv = t.conversaId ? db.conversa(t.conversaId) : motor.direta(ws.id, c.get('pessoa').id, a)
    const e = db.criaExecucao({
      workspaceId: ws.id,
      agenteId: a.id,
      conversaId: conv?.id ?? null,
      tarefaId: t.id,
      pessoaId: c.get('pessoa').id,
      pedido: `Tarefa #${t.numero}: ${t.titulo}${t.descricao ? `\n\n${t.descricao}` : ''}`,
      titulo: t.titulo,
    })
    const nova = db.atualizaTarefa(t.id, { estado: 'doing', voltas: 0 })
    if (nova) avisa(ws.id, { tipo: 'tarefa', tarefa: nova })
    motor.enfileira(e)
    return c.json(e, 201)
  })
}
