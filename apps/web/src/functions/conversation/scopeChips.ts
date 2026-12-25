import type { Access, ScopeItem } from '@broto/types'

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
