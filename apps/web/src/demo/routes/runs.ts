import { OPEN_DELEGATION } from '@broto/types'
import { createRun } from '../criadores'
import { enqueue } from '../run'
import { ensure, type RequestRecord, type ResponseRecord, stop } from '../server'
import { delegations, delegationWaits, messages, notify, now, RequestError, runs, ws } from '../state'

export function runsRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2, r3, r4] = p.partes
  const m = p.metodo
  switch (r2) {
    case 'execucoes': {
      if (!r3) {
        const states = p.busca.get('estados')?.split(',').filter(Boolean)
        return [
          200,
          runs
            .filter((e) => !states || states.includes(e.estado))
            .sort((x, y) => y.criadoEm - x.criadoEm)
            .slice(0, 100),
        ]
      }
      const e = ensure(runs.find((x) => x.id === r3))
      if (r4 === 'parar') return [200, stop(e, true)]
      if (r4 === 'de-novo' && m === 'POST') {
        const line = messages.find((x) => x.execucaoId === e.id && x.partes[0]?.tipo === 'stopped')
        const part = line?.partes[0]
        if (!line || part?.tipo !== 'stopped') throw new RequestError(400, 'There is no request to redo.')
        if (part.asked) throw new RequestError(409, 'This request was already asked again.')
        line.partes = [{ ...part, asked: true }]
        notify({ tipo: 'mensagem-alterada', conversaId: line.conversaId, mensagem: { ...line } })
        const again = createRun({
          agenteId: e.agenteId,
          conversaId: e.conversaId,
          threadId: e.threadId,
          pedido: e.pedido,
          titulo: e.titulo,
        })
        enqueue(again)
        return [201, again]
      }
      if (r4 === 'detalhe') {
        const event = {
          id: `ev-${e.id}`,
          workspaceId: ws.id,
          agenteId: e.agenteId,
          tipo: e.rotinaId ? 'rotina' : e.tarefaId ? 'tarefa' : 'mensagem',
          chave: null,
          conversaId: e.conversaId,
          threadId: e.threadId,
          pessoaId: e.pessoaId,
          tarefaId: e.tarefaId,
          rotinaId: e.rotinaId,
          texto: e.pedido,
          titulo: e.titulo,
          estado: 'feito',
          execucaoId: e.id,
          prontoEm: e.criadoEm,
          criadoEm: e.criadoEm,
        }
        return [
          200,
          {
            execucao: e,
            eventos: e.delegacaoId ? [] : [event],
            efeitos: [],
            delegacoes: delegations.filter((d) => d.origemExecucaoId === e.id),
            origem: e.delegacaoId ? (delegations.find((d) => d.id === e.delegacaoId) ?? null) : null,
          },
        ]
      }
      break
    }

    case 'delegacoes': {
      if (!r3) {
        const openItems = p.busca.get('abertas') === '1'
        return [200, delegations.filter((d) => !openItems || OPEN_DELEGATION.includes(d.estado))]
      }
      const d = ensure(delegations.find((x) => x.id === r3))
      if (r4 === 'cancelar' && m === 'POST') {
        if (!OPEN_DELEGATION.includes(d.estado))
          throw new RequestError(409, 'This request has already finished.')
        const x = runs.find((y) => y.id === d.execucaoId)
        if (x) stop(x)
        if (OPEN_DELEGATION.includes(d.estado)) {
          Object.assign(d, { estado: 'canceled', erro: 'cancelled by a person', atualizadoEm: now() })
          notify({ tipo: 'delegacao', delegacao: d })
          delegationWaits.get(d.id)?.(d)
        }
        return [200, d]
      }
      return [200, d]
    }
  }
  return undefined
}
