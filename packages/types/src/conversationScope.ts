import type { Agent } from './agent'
import type { Id } from './id'
import type { Access } from './tools'
import { effectiveAccess, TOOL_GROUPS } from './tools'
import { translatedRecord } from './translatedRecord'

const ORDER: Record<Access, number> = { nenhum: 0, ler: 1, escrever: 2 }

export const UNDO_SCOPE_MS = 10_000

export const isAccess = (x: unknown): x is Access => typeof x === 'string' && Object.hasOwn(ORDER, x)

export const smallerAccess = (a: Access, b: Access): Access => (ORDER[a] <= ORDER[b] ? a : b)

export type ConversationReductions = Record<string, Access>

export type NotReasonCan = 'desligado-no-agente' | 'sem-maquina' | 'tirado-na-conversa' | 'escopo-ilegivel'

export interface ScopeItem {
  grupo: string
  nome: string
  acesso: Access
  doAgente: Access
  motivo: NotReasonCan | null
}

export interface ConversationScope {
  pode: ScopeItem[]
  naoPode: ScopeItem[]
  restrito: boolean
}

export const REASON_TEXT: Record<NotReasonCan, string> = translatedRecord({
  'desligado-no-agente': 'scope.reason.offOnAgent',
  'sem-maquina': 'scope.reason.noMachine',
  'tirado-na-conversa': 'scope.reason.removedInChat',
  'escopo-ilegivel': 'scope.reason.unreadable',
})

export function canReduce(current: Access, fresh: Access): boolean {
  return ORDER[fresh] < ORDER[current]
}

export function canExpand(current: Access, fresh: Access, ofAgent: Access): boolean {
  return ORDER[fresh] > ORDER[current] && ORDER[fresh] <= ORDER[ofAgent]
}

export function validReductions(raw: unknown): ConversationReductions {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const groups = new Set(TOOL_GROUPS.map((g) => g.id))
  const out: ConversationReductions = {}
  for (const [group, access] of Object.entries(raw as Record<string, unknown>)) {
    if (!Object.hasOwn(raw, group) || !groups.has(group)) continue
    out[group] = isAccess(access) ? access : 'nenhum'
  }
  return out
}

export function conversationScope(
  agent: Pick<Agent, 'id' | 'acessos'>,
  mainId: Id | null,
  reductions: ConversationReductions | null,
  withoutMachine = false,
): ConversationScope {
  const can: ScopeItem[] = []
  const notCan: ScopeItem[] = []
  for (const g of TOOL_GROUPS) {
    const ofAgent = effectiveAccess(agent, g.id, mainId)
    if (reductions === null) {
      notCan.push({
        grupo: g.id,
        nome: g.nome,
        acesso: 'nenhum',
        doAgente: ofAgent,
        motivo: 'escopo-ilegivel',
      })
      continue
    }
    if (g.id === 'computador' && withoutMachine && ofAgent !== 'nenhum') {
      notCan.push({ grupo: g.id, nome: g.nome, acesso: 'nenhum', doAgente: ofAgent, motivo: 'sem-maquina' })
      continue
    }
    const request: unknown = Object.hasOwn(reductions, g.id) ? reductions[g.id] : undefined
    const access =
      request === undefined ? ofAgent : smallerAccess(ofAgent, isAccess(request) ? request : 'nenhum')
    if (access !== 'nenhum') {
      can.push({ grupo: g.id, nome: g.nome, acesso: access, doAgente: ofAgent, motivo: null })
      continue
    }
    const reason: NotReasonCan = ofAgent === 'nenhum' ? 'desligado-no-agente' : 'tirado-na-conversa'
    notCan.push({ grupo: g.id, nome: g.nome, acesso: access, doAgente: ofAgent, motivo: reason })
  }
  return { pode: can, naoPode: notCan, restrito: reductions === null }
}
