import {
  type Access,
  type Agent,
  type ConversationReductions,
  type ConversationScope,
  conversationScope,
  effectiveAccess,
  type Id,
  smallerAccess,
  TOOL_GROUPS,
  validReductions,
} from '@broto/tipos'

type AgenteMotor = Pick<Agent, 'id' | 'acessos' | 'maquinaId'>

export function acessoNoMotor(agente: AgenteMotor, grupo: string, principalId: Id | null): Access {
  if (grupo === 'gestao') return effectiveAccess(agente, grupo, principalId)
  if (grupo === 'computador' && !agente.maquinaId) return 'nenhum'
  return agente.acessos[grupo] ?? 'nenhum'
}

function comoNoMotor<T extends AgenteMotor>(agente: T, principalId: Id | null): T {
  const acessos: Record<string, Access> = { ...agente.acessos }
  for (const g of TOOL_GROUPS) acessos[g.id] = acessoNoMotor(agente, g.id, principalId)
  return { ...agente, acessos }
}

export function escopoDoMotor(
  agente: AgenteMotor,
  principalId: Id | null,
  reducoes: unknown,
): ConversationScope {
  const r = reducoes === null ? null : validReductions(reducoes)
  return conversationScope(comoNoMotor(agente, principalId), principalId, r)
}

export function aplicaReducoes<T extends AgenteMotor>(
  agente: T,
  principalId: Id | null,
  reducoes: unknown,
): T {
  if (reducoes === null) {
    const acessos: Record<string, Access> = {}
    for (const chave of Object.keys(agente.acessos)) acessos[chave] = 'nenhum'
    for (const g of TOOL_GROUPS) acessos[g.id] = 'nenhum'
    return { ...agente, acessos, maquinaId: null }
  }
  const validas: ConversationReductions = validReductions(reducoes)
  const base = comoNoMotor(agente, principalId)
  const acessos: Record<string, Access> = { ...base.acessos }
  for (const [grupo, pedido] of Object.entries(validas)) {
    acessos[grupo] = smallerAccess(base.acessos[grupo] ?? 'nenhum', pedido)
  }
  return { ...agente, acessos }
}
