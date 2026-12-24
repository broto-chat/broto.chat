import { type Agent, createCycle, sameMemory } from '@broto/types'
import {
  agent,
  agentByName,
  conversationForList,
  createAgent,
  createMemory,
  createMessage,
  direct,
  disk,
  register,
  withDescription,
} from '../criadores'
import { ensure, type RequestRecord, type ResponseRecord } from '../server'
import {
  agents,
  DAY,
  eu,
  events,
  memories,
  notify,
  now,
  people,
  RequestError,
  routines,
  runs,
  ws,
} from '../state'

export function agentsRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2, r3, r4, r5] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'agentes': {
      if (!r3) {
        if (m === 'POST') {
          const nome = String(b.nome ?? '').trim()
          if (!nome) throw new RequestError(400, 'Give the agent a name.')
          if (agentByName(nome)) throw new RequestError(409, `An agent named ${nome} already exists.`)
          const a = createAgent({ ...(b as Partial<Agent>), nome })
          register('agente.criado', `Created the agent ${a.nome}`, { tipo: 'person', id: eu.id })
          notify({ tipo: 'agente', agente: a })
          const dm = direct(a)
          const hi = createMessage({
            conversaId: dm.id,
            autorTipo: 'agent',
            autorId: a.id,
            texto: `Hi! I'm ${a.nome}${a.funcao ? `, ${a.funcao.toLowerCase()}` : ''}. Tell me what you need: I can write documents, create tasks and schedule follow-ups.`,
          })
          dm.lidaEm = hi.criadoEm
          notify({ tipo: 'conversa', conversa: conversationForList(dm) })
          return [201, { agente: a, conversaId: dm.id }]
        }
        return [200, agents.filter((a) => p.busca.get('arquivados') === '1' || !a.arquivado)]
      }
      if (r3 === 'lote' && m === 'POST') {
        const done: Agent[] = []
        const rejected: { id: string; nome: string; motivo: string }[] = []
        for (const it of b.itens as (Partial<Agent> & { id: string })[]) {
          const a = agent(it.id)
          if (!a) continue
          const { id: _, ...mud } = it
          if (mud.respondeA && createCycle(a.id, mud.respondeA, agents)) {
            rejected.push({ id: a.id, nome: a.nome, motivo: 'would close a loop' })
            continue
          }
          Object.assign(a, mud)
          done.push(a)
          notify({ tipo: 'agente', agente: a })
        }
        if (done.length)
          register(
            'agente.lote',
            `Changed ${done.length === 1 ? done[0]?.nome : `${done.length} agents`} at once`,
            { tipo: 'person', id: eu.id },
          )
        return [200, { feitos: done, recusados: rejected }]
      }
      const a = ensure(agent(r3))
      if (!r4) {
        if (m === 'PATCH') {
          const fresh = b as Partial<Agent>
          if (fresh.nome && fresh.nome.toLowerCase() !== a.nome.toLowerCase() && agentByName(fresh.nome))
            throw new RequestError(409, `An agent named ${fresh.nome} already exists.`)
          if (fresh.respondeA && createCycle(a.id, fresh.respondeA, agents))
            throw new RequestError(409, 'That would end up with an agent reporting to itself.')
          const before = Object.fromEntries(Object.keys(fresh).map((k) => [k, a[k as keyof Agent]]))
          Object.assign(a, fresh)
          register(
            'agente.alterado',
            `Changed ${Object.keys(fresh).join(', ')} of ${a.nome}`,
            { tipo: 'person', id: eu.id },
            { agenteId: a.id, antes: before },
          )
          notify({ tipo: 'agente', agente: a })
          return [200, a]
        }
        const week = now() - 7 * DAY
        const my = runs.filter((e) => e.agenteId === a.id).sort((x, y) => y.criadoEm - x.criadoEm)
        const ofWeek = my.filter((e) => e.criadoEm >= week)
        return [
          200,
          {
            agente: a,
            execucoes: my.slice(0, 20),
            rotinas: routines.filter((r) => r.agenteId === a.id).map(withDescription),
            uso: {
              execucoes: ofWeek.length,
              entrada: ofWeek.reduce((x, e) => x + e.tokensEntrada, 0),
              saida: ofWeek.reduce((x, e) => x + e.tokensSaida, 0),
            },
          },
        ]
      }
      if (r4 === 'arquivar') {
        if (ws.ajustes.principalId === a.id) ws.ajustes.principalId = null
        Object.assign(a, { arquivado: true, estado: 'sleeping' })
        register('agente.arquivado', `Archived ${a.nome}`, { tipo: 'person', id: eu.id })
        notify({ tipo: 'agente', agente: a })
        return [200, a]
      }
      if (r4 === 'conversa') return [200, conversationForList(direct(a))]
      if (r4 === 'duplicar') {
        let n = `${a.nome} 2`
        for (let i = 3; agentByName(n); i++) n = `${a.nome} ${i}`
        const {
          id: _i,
          nome: _n,
          estado: _e,
          atividade: _at,
          estadoDesde: _ed,
          criadoEm: _c,
          pausado: _p,
          maquinaId: _m,
          ...resto
        } = a
        const fresh = createAgent({ ...resto, nome: n })
        register('agente.criado', `Duplicated ${a.nome} as ${n}`, { tipo: 'person', id: eu.id })
        notify({ tipo: 'agente', agente: fresh })
        const dm = direct(fresh)
        notify({ tipo: 'conversa', conversa: conversationForList(dm) })
        return [201, { agente: fresh, conversaId: dm.id }]
      }
      if (r4 === 'versoes')
        return [
          200,
          events
            .filter(
              (e) =>
                e.tipo === 'agente.alterado' &&
                e.dados.agenteId === a.id &&
                typeof (e.dados.antes as { instrucoes?: unknown } | undefined)?.instrucoes === 'string',
            )
            .map((e) => ({
              em: e.criadoEm,
              por: people.find((x) => x.id === e.atorId)?.nome ?? 'System',
              instrucoes: (e.dados.antes as { instrucoes: string }).instrucoes,
            })),
        ]
      if (r4 === 'memoria' && r5 === 'organizar' && m === 'POST') {
        const my = memories.filter((x) => x.agenteId === a.id && x.estado === 'active')
        const before = my.length
        const seen: typeof my = []
        for (const x of my) {
          const equal = seen.find((v) => sameMemory(v.texto, x.texto))
          if (equal && x.origem === 'agent') memories.splice(memories.indexOf(x), 1)
          else seen.push(x)
        }
        const after = memories.filter((x) => x.agenteId === a.id && x.estado === 'active').length
        return [200, { antes: before, depois: after, juntadas: 0, removidas: before - after }]
      }
      if (r4 === 'memorias') {
        if (m === 'POST') {
          const text = String(b.texto ?? '').trim()
          if (!text) throw new RequestError(400, 'Write what the agent should remember.')
          const fresh = createMemory(a, text.slice(0, 500), 'person')
          notify({ tipo: 'memoria', memoria: fresh })
          return [201, fresh]
        }
        return [200, memories.filter((x) => x.agenteId === a.id)]
      }
      if (r4 === 'arquivos') {
        const folder = (p.busca.get('pasta') ?? '.').replace(/^\.\/?/, '').replace(/\/$/, '')
        const pre = folder ? `${folder}/` : ''
        const items = new Map<string, { nome: string; pasta: boolean; tamanho: number }>()
        for (const [path, content] of disk(a.id)) {
          if (!path.startsWith(pre)) continue
          const rest = path.slice(pre.length)
          const [first, ...more] = rest.split('/')
          if (!first) continue
          items.set(
            first,
            more.length
              ? { nome: first, pasta: true, tamanho: 0 }
              : { nome: first, pasta: false, tamanho: new Blob([content]).size },
          )
        }
        return [
          200,
          [...items.values()].sort(
            (x, y) => Number(y.pasta) - Number(x.pasta) || x.nome.localeCompare(y.nome),
          ),
        ]
      }
      break
    }
  }
  return undefined
}
