import type { ManagementChange } from '@broto/types'
import { agent } from '../criadores'
import { applyDemo } from '../management'
import { ensure, type RequestRecord, type ResponseRecord } from '../server'
import {
  connections,
  demoChanges,
  demoProposals,
  departments,
  eu,
  invites,
  newId,
  notify,
  now,
  people,
  RequestError,
  routines,
  teamRoles,
  ws,
} from '../state'

function undoDemoTeam(mu: ManagementChange) {
  const take = <T extends { id: string }>(l: T[]) => {
    const i = l.findIndex((x) => x.id === mu.alvoId)
    if (i >= 0) l.splice(i, 1)
  }
  if (mu.alvoTipo === 'convite') take(invites)
  else if (mu.alvoTipo === 'pessoa') Object.assign(people.find((x) => x.id === mu.alvoId) ?? {}, mu.antes)
  else if (mu.alvoTipo === 'cargo') {
    if (mu.acao === 'criar') take(teamRoles)
    else Object.assign(teamRoles.find((x) => x.id === mu.alvoId) ?? {}, mu.antes)
  } else if (mu.alvoTipo === 'setor') {
    if (mu.acao === 'criar') take(departments)
    else Object.assign(departments.find((x) => x.id === mu.alvoId) ?? {}, mu.antes)
  } else if (mu.alvoTipo === 'conexao') {
    const cx = connections.find((x) => x.id === mu.alvoId)
    if (cx && mu.antes) {
      if (typeof mu.antes.nome === 'string') cx.nome = mu.antes.nome
      if (typeof mu.antes.ligada === 'boolean') cx.estado = mu.antes.ligada ? 'connected' : 'disconnected'
      notify({ tipo: 'conexao', conexao: cx })
    }
  } else throw new RequestError(409, 'In the demo this only works in the installed version.')
  notify({ tipo: 'membros' })
}

export function changesRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2, r3, r4] = p.partes
  const m = p.metodo
  switch (r2) {
    case 'mudancas': {
      if (!r3 && m === 'GET') {
        const target = p.busca.get('alvo')
        return [200, demoChanges.filter((x) => !target || x.alvoId === target)]
      }
      const mu = ensure(demoChanges.find((x) => x.id === r3))
      if (r4 === 'desfazer' && m === 'POST') {
        if (mu.desfeitaEm) throw new RequestError(409, 'This change has already been undone.')
        const rollback: ManagementChange = {
          ...mu,
          id: newId('mu'),
          acao: 'desfazer',
          autorTipo: 'person',
          autorId: eu.id,
          antes: mu.depois,
          depois: mu.antes ?? { arquivado: true },
          propostaId: null,
          motivo: 'undone from the screen',
          criadoEm: now(),
        }
        const a = mu.alvoTipo === 'agente' ? agent(mu.alvoId) : undefined
        if (a && mu.acao === 'criar') a.arquivado = true
        else if (a) Object.assign(a, mu.antes)
        else if (mu.alvoTipo === 'workspace') Object.assign(ws.ajustes, mu.antes)
        else if (mu.alvoTipo === 'rotina') {
          const i = routines.findIndex((r) => r.id === mu.alvoId)
          if (i >= 0) routines.splice(i, 1)
        } else undoDemoTeam(mu)
        if (a) notify({ tipo: 'agente', agente: a })
        mu.desfeitaEm = now()
        mu.desfeitaPor = eu.id
        demoChanges.unshift(rollback)
        notify({ tipo: 'mudanca', mudanca: rollback })
        return [200, rollback]
      }
      break
    }

    case 'propostas': {
      if (!r3 && m === 'GET') return [200, demoProposals]
      const pr = ensure(demoProposals.find((x) => x.id === r3))
      if (pr.estado !== 'open') throw new RequestError(409, 'This proposal has already been decided.')
      if (r4 === 'aplicar' && m === 'POST') {
        for (const item of pr.itens) applyDemo(item, { tipo: 'person', id: eu.id }, pr.id, pr.titulo)
        Object.assign(pr, { estado: 'applied', decididaPor: eu.id, decididaEm: now() })
      } else if (r4 === 'recusar' && m === 'POST') {
        Object.assign(pr, { estado: 'declined', decididaPor: eu.id, decididaEm: now() })
      } else break
      notify({ tipo: 'proposta', proposta: pr })
      return [200, pr]
    }
  }
  return undefined
}
