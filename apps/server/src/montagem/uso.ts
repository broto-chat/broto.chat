import type { Db } from '@broto/db'
import { type Agent, cost, createCycle, type Id, limitOf, monthStart, type Workspace } from '@broto/tipos'
import { doWs, ErroPedido } from '../http/pedido'

export function criaUso(db: Db) {
  const precoDe = (ws: Workspace) => {
    const cache = new Map<Id, Agent | null>()
    return (agenteId: Id, entrada: number, saida: number) => {
      if (!cache.has(agenteId)) cache.set(agenteId, db.agent(agenteId))
      const a = cache.get(agenteId)
      return a ? (cost(a.provedor, a.modelo, entrada, saida, ws.ajustes.precos) ?? 0) : 0
    }
  }
  const donoDe = (agenteId: Id) => db.agent(agenteId)?.responsavelId ?? null
  const usoDaPessoa = (ws: Workspace, pessoaId: Id) => {
    const m = db.member(ws.id, pessoaId)
    const execs = db
      .runsSince(ws.id, monthStart())
      .filter((e) => (e.pessoaId ?? donoDe(e.agenteId)) === pessoaId)
    const gasto = execs.reduce((s, e) => s + precoDe(ws)(e.agenteId, e.tokensEntrada, e.tokensSaida), 0)
    const limite = m ? limitOf(m, ws.ajustes.limites) : { valor: null, origem: 'padrao' as const }
    return {
      gasto,
      pedidos: execs.length,
      limite: limite.valor,
      origem: limite.origem,
      noLimite: ws.ajustes.limites.noLimite,
    }
  }
  const validaOrganizacao = (ws: Workspace, antes: Agent, m: Partial<Agent>) => {
    if (m.setorId) doWs(db.department(m.setorId), ws)
    if (m.responsavelId && !db.member(ws.id, m.responsavelId))
      throw new ErroPedido(400, 'That person is not on the team.')
    if (m.respondeA) {
      doWs(db.agent(m.respondeA), ws)
      if (createCycle(antes.id, m.respondeA, db.agents(ws.id)))
        throw new ErroPedido(409, 'That would make an agent reply to itself.')
    }
  }
  return { precoDe, donoDe, usoDaPessoa, validaOrganizacao }
}
