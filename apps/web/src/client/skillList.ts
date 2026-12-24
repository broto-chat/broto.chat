import type { Skill } from '@broto/types'

export function activeSkills(list: Skill[], changed: Skill, removed = false): Skill[] {
  if (removed || changed.estado === 'proposed') return list.filter((h) => h.id !== changed.id)
  return list.some((h) => h.id === changed.id)
    ? list.map((h) => (h.id === changed.id ? changed : h))
    : [...list, changed]
}
