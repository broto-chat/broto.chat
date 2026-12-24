import { agent, createRun, createTask, direct } from '../criadores'
import { enqueue } from '../run'
import { ensure, type RequestRecord, type ResponseRecord } from '../server'
import { eu, newId, notify, now, RequestError, tasks } from '../state'

export function tasksRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2, r3, r4] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'tarefas': {
      if (!r3) {
        if (m === 'POST') {
          const title = String(b.titulo ?? '').trim()
          if (!title) throw new RequestError(400, 'Give the task a title.')
          const t = createTask({
            titulo: title,
            descricao: String(b.descricao ?? ''),
            agenteId: (b.agenteId as string | null) ?? null,
            prazo: typeof b.prazo === 'number' ? b.prazo : null,
            prioridade: b.prioridade === 'high' || b.prioridade === 'low' ? b.prioridade : 'normal',
          })
          notify({ tipo: 'tarefa', tarefa: t })
          return [201, t]
        }
        return [200, [...tasks].sort((a, b) => b.numero - a.numero)]
      }
      if (r3 === 'arquivar-feitas') {
        for (const t of tasks.filter((x) => x.estado === 'done' && !x.arquivada)) {
          t.arquivada = true
          notify({ tipo: 'tarefa', tarefa: t })
        }
        return [200, { ok: true }]
      }
      const t = ensure(tasks.find((x) => x.id === r3))
      if (r4 === 'comecar') {
        const a = agent(t.agenteId ?? '')
        if (!a) throw new RequestError(400, 'Choose an agent for the task.')
        const conversation = t.conversaId ?? direct(a).id
        const e = createRun({
          agenteId: a.id,
          conversaId: conversation,
          tarefaId: t.id,
          pedido: `Task #${t.numero}: ${t.titulo}${t.descricao ? `\n\n${t.descricao}` : ''}`,
          titulo: t.titulo,
        })
        Object.assign(t, { estado: 'doing', atualizadoEm: now() })
        notify({ tipo: 'tarefa', tarefa: t })
        notify({ tipo: 'execucao', execucao: e })
        enqueue(e)
        return [201, e]
      }
      if (r4 === 'comentarios') {
        const text = String(b.texto ?? '').trim()
        if (!text) throw new RequestError(400, 'Write the comment.')
        t.comentarios = [
          ...t.comentarios,
          { id: newId('cm'), autorTipo: 'person', autorId: eu.id, texto: text, em: now() },
        ]
        t.atualizadoEm = now()
        notify({ tipo: 'tarefa', tarefa: t })
        return [201, t]
      }
      if (m === 'DELETE') {
        tasks.splice(tasks.indexOf(t), 1)
        return [200, { ok: true }]
      }
      if (m === 'PATCH') {
        Object.assign(t, b, { atualizadoEm: now() })
        notify({ tipo: 'tarefa', tarefa: t })
        return [200, t]
      }
      break
    }
  }
  return undefined
}
