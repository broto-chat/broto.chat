import type { Banco } from '@broto/db'
import { type Agente, criaCiclo, custo, type Id, inicioDoMes, limiteDe, type Workspace } from '@broto/tipos'
import { doWs, ErroPedido } from '../http/pedido'

export function criaUso(db: Banco) {
  const precoDe = (ws: Workspace) => {
    const cache = new Map<Id, Agente | null>()
    return (agenteId: Id, entrada: number, saida: number) => {
      if (!cache.has(agenteId)) cache.set(agenteId, db.agente(agenteId))
      const a = cache.get(agenteId)
      return a ? (custo(a.provedor, a.modelo, entrada, saida, ws.ajustes.precos) ?? 0) : 0
    }
  }
  const donoDe = (agenteId: Id) => db.agente(agenteId)?.responsavelId ?? null
  const usoDaPessoa = (ws: Workspace, pessoaId: Id) => {
    const m = db.membro(ws.id, pessoaId)
    const execs = db
      .execucoesDesde(ws.id, inicioDoMes())
      .filter((e) => (e.pessoaId ?? donoDe(e.agenteId)) === pessoaId)
    const gasto = execs.reduce((s, e) => s + precoDe(ws)(e.agenteId, e.tokensEntrada, e.tokensSaida), 0)
    const limite = m ? limiteDe(m, ws.ajustes.limites) : { valor: null, origem: 'padrao' as const }
    return {
      gasto,
      pedidos: execs.length,
      limite: limite.valor,
      origem: limite.origem,
      noLimite: ws.ajustes.limites.noLimite,
    }
  }
  const validaOrganizacao = (ws: Workspace, antes: Agente, m: Partial<Agente>) => {
    if (m.setorId) doWs(db.setor(m.setorId), ws)
    if (m.responsavelId && !db.membro(ws.id, m.responsavelId))
      throw new ErroPedido(400, 'That person is not on the team.')
    if (m.respondeA) {
      doWs(db.agente(m.respondeA), ws)
      if (criaCiclo(antes.id, m.respondeA, db.agentes(ws.id)))
        throw new ErroPedido(409, 'That would make an agent reply to itself.')
    }
  }
  return { precoDe, donoDe, usoDaPessoa, validaOrganizacao }
}
