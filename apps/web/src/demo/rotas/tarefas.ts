import { agente, criaExecucao, criaTarefa, direta } from '../criadores'
import { agora, avisa, ErroPedido, eu, novoId, tarefas } from '../estado'
import { enfileira } from '../execucao'
import { exige, type Pedido, type Resposta } from '../servidor'

export function rotas(p: Pedido): Resposta | undefined {
  const [, , r2, r3, r4] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'tarefas': {
      if (!r3) {
        if (m === 'POST') {
          const titulo = String(b.titulo ?? '').trim()
          if (!titulo) throw new ErroPedido(400, 'Give the task a title.')
          const t = criaTarefa({
            titulo,
            descricao: String(b.descricao ?? ''),
            agenteId: (b.agenteId as string | null) ?? null,
            prazo: typeof b.prazo === 'number' ? b.prazo : null,
            prioridade: b.prioridade === 'alta' || b.prioridade === 'baixa' ? b.prioridade : 'normal',
          })
          avisa({ tipo: 'tarefa', tarefa: t })
          return [201, t]
        }
        return [200, [...tarefas].sort((a, b) => b.numero - a.numero)]
      }
      if (r3 === 'arquivar-feitas') {
        for (const t of tarefas.filter((x) => x.estado === 'feita' && !x.arquivada)) {
          t.arquivada = true
          avisa({ tipo: 'tarefa', tarefa: t })
        }
        return [200, { ok: true }]
      }
      const t = exige(tarefas.find((x) => x.id === r3))
      if (r4 === 'comecar') {
        const a = agente(t.agenteId ?? '')
        if (!a) throw new ErroPedido(400, 'Choose an agent for the task.')
        const conv = t.conversaId ?? direta(a).id
        const e = criaExecucao({
          agenteId: a.id,
          conversaId: conv,
          tarefaId: t.id,
          pedido: `Task #${t.numero}: ${t.titulo}${t.descricao ? `\n\n${t.descricao}` : ''}`,
          titulo: t.titulo,
        })
        Object.assign(t, { estado: 'fazendo', atualizadoEm: agora() })
        avisa({ tipo: 'tarefa', tarefa: t })
        avisa({ tipo: 'execucao', execucao: e })
        enfileira(e)
        return [201, e]
      }
      if (r4 === 'comentarios') {
        const texto = String(b.texto ?? '').trim()
        if (!texto) throw new ErroPedido(400, 'Write the comment.')
        t.comentarios = [
          ...t.comentarios,
          { id: novoId('cm'), autorTipo: 'pessoa', autorId: eu.id, texto, em: agora() },
        ]
        t.atualizadoEm = agora()
        avisa({ tipo: 'tarefa', tarefa: t })
        return [201, t]
      }
      if (m === 'DELETE') {
        tarefas.splice(tarefas.indexOf(t), 1)
        return [200, { ok: true }]
      }
      if (m === 'PATCH') {
        Object.assign(t, b, { atualizadoEm: agora() })
        avisa({ tipo: 'tarefa', tarefa: t })
        return [200, t]
      }
      break
    }
  }
  return undefined
}
