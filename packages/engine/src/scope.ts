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
} from '@broto/types'

type EngineAgent = Pick<Agent, 'id' | 'acessos' | 'maquinaId'>

export function engineAccess(agent: EngineAgent, group: string, mainId: Id | null): Access {
  if (group === 'gestao') return effectiveAccess(agent, group, mainId)
  if (group === 'computador' && !agent.maquinaId) return 'nenhum'
  return agent.acessos[group] ?? 'nenhum'
}

function asInEngine<T extends EngineAgent>(agent: T, mainId: Id | null): T {
  const accesses: Record<string, Access> = { ...agent.acessos }
  for (const g of TOOL_GROUPS) accesses[g.id] = engineAccess(agent, g.id, mainId)
  return { ...agent, acessos: accesses }
}

export function engineScope(agent: EngineAgent, mainId: Id | null, reductions: unknown): ConversationScope {
  const r = reductions === null ? null : validReductions(reductions)
  return conversationScope(asInEngine(agent, mainId), mainId, r)
}

export function applyReductions<T extends EngineAgent>(agent: T, mainId: Id | null, reductions: unknown): T {
  if (reductions === null) {
    const accesses: Record<string, Access> = {}
    for (const key of Object.keys(agent.acessos)) accesses[key] = 'nenhum'
    for (const g of TOOL_GROUPS) accesses[g.id] = 'nenhum'
    return { ...agent, acessos: accesses, maquinaId: null }
  }
  const valid: ConversationReductions = validReductions(reductions)
  const base = asInEngine(agent, mainId)
  const accesses: Record<string, Access> = { ...base.acessos }
  for (const [group, request] of Object.entries(valid)) {
    accesses[group] = smallerAccess(base.acessos[group] ?? 'nenhum', request)
  }
  return { ...agent, acessos: accesses }
}
