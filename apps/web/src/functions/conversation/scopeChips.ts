import { type Access, type Agent, type ConversationScope, REASON_TEXT, type ScopeItem } from '@broto/types'

export const SHOWN_CAN = 3
export const SHOWN_CANNOT = 2

export const lowerLevels = (current: Access): Access[] =>
  current === 'escrever' ? ['escrever', 'ler', 'nenhum'] : current === 'ler' ? ['ler', 'nenhum'] : []

export function chipsOf(items: ScopeItem[], max: number) {
  const removedFirst = [...items].sort(
    (a, b) => Number(b.motivo === 'tirado-na-conversa') - Number(a.motivo === 'tirado-na-conversa'),
  )
  return { shown: removedFirst.slice(0, max), hidden: Math.max(0, items.length - max) }
}

export const reasonText = (item: ScopeItem) => (item.motivo ? REASON_TEXT[item.motivo] : '')

export const changesOnAgent = (item: ScopeItem) =>
  item.motivo === 'desligado-no-agente' || item.motivo === 'sem-maquina'

export const hasAppAccess = (accesses: Agent['acessos']) =>
  Object.entries(accesses).some(([key, access]) => key.startsWith('app:') && access !== 'nenhum')

export function rowState(
  current: { scope: ConversationScope | null; failed: boolean } | null,
  apps: boolean,
) {
  if (current?.failed) return 'readFailed'
  const scope = current?.scope
  if (!scope) return 'loading'
  if (scope.restrito) return 'restricted'
  if (scope.pode.length || scope.naoPode.some((x) => x.motivo === 'tirado-na-conversa')) return 'chips'
  return apps ? 'appsOnly' : 'onlyTalks'
}
