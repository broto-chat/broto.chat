import type { Db } from '@broto/db'
import { type Agent, cost, createCycle, type Id, limitOf, monthStart, type Workspace } from '@broto/types'
import { ofWs, RequestError } from '../http/request'

export function createUsage(db: Db) {
  const priceOf = (ws: Workspace) => {
    const cache = new Map<Id, Agent | null>()
    return (agentId: Id, input: number, output: number) => {
      if (!cache.has(agentId)) cache.set(agentId, db.agent(agentId))
      const a = cache.get(agentId)
      return a ? (cost(a.provedor, a.modelo, input, output, ws.ajustes.precos) ?? 0) : 0
    }
  }
  const ownerOf = (agentId: Id) => db.agent(agentId)?.responsavelId ?? null
  const personUsage = (ws: Workspace, personId: Id) => {
    const m = db.member(ws.id, personId)
    const runs = db
      .runsSince(ws.id, monthStart())
      .filter((e) => (e.pessoaId ?? ownerOf(e.agenteId)) === personId)
    const spent = runs.reduce((s, e) => s + priceOf(ws)(e.agenteId, e.tokensEntrada, e.tokensSaida), 0)
    const limit = m ? limitOf(m, ws.ajustes.limites) : { valor: null, origem: 'padrao' as const }
    return {
      gasto: spent,
      pedidos: runs.length,
      limite: limit.valor,
      origem: limit.origem,
      noLimite: ws.ajustes.limites.noLimite,
    }
  }
  const validateOrganization = (ws: Workspace, before: Agent, m: Partial<Agent>) => {
    if (m.setorId) ofWs(db.department(m.setorId), ws)
    if (m.responsavelId && !db.member(ws.id, m.responsavelId))
      throw new RequestError(400, 'That person is not on the team.')
    if (m.respondeA) {
      ofWs(db.agent(m.respondeA), ws)
      if (createCycle(before.id, m.respondeA, db.agents(ws.id)))
        throw new RequestError(409, 'That would make an agent reply to itself.')
    }
  }
  return {
    precoDe: priceOf,
    donoDe: ownerOf,
    usoDaPessoa: personUsage,
    validaOrganizacao: validateOrganization,
  }
}
