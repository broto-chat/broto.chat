import type { Agent } from './agent'
import type { Id } from './id'
import { englishGroup } from './renamedTools'
import { englishValue } from './renamedValues'
import type { Access } from './tools'
import { effectiveAccess, TOOL_GROUPS } from './tools'
import { translatedRecord } from './translatedRecord'

const ORDER: Record<Access, number> = { none: 0, read: 1, write: 2 }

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
  for (const [stored, level] of Object.entries(raw as Record<string, unknown>)) {
    const group = englishGroup(stored)
    if (!Object.hasOwn(raw, stored) || !groups.has(group)) continue
    if (group !== stored && Object.hasOwn(raw, group)) continue
    const access = englishValue('agents.access', level)
    out[group] = isAccess(access) ? access : 'none'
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
        acesso: 'none',
        doAgente: ofAgent,
        motivo: 'escopo-ilegivel',
      })
      continue
    }
    if (g.id === 'computador' && withoutMachine && ofAgent !== 'none') {
      notCan.push({ grupo: g.id, nome: g.nome, acesso: 'none', doAgente: ofAgent, motivo: 'sem-maquina' })
      continue
    }
    const request: unknown = Object.hasOwn(reductions, g.id) ? reductions[g.id] : undefined
    const access =
      request === undefined ? ofAgent : smallerAccess(ofAgent, isAccess(request) ? request : 'none')
    if (access !== 'none') {
      can.push({ grupo: g.id, nome: g.nome, acesso: access, doAgente: ofAgent, motivo: null })
      continue
    }
    const reason: NotReasonCan = ofAgent === 'none' ? 'desligado-no-agente' : 'tirado-na-conversa'
    notCan.push({ grupo: g.id, nome: g.nome, acesso: access, doAgente: ofAgent, motivo: reason })
  }
  return { pode: can, naoPode: notCan, restrito: reductions === null }
}
