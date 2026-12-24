import { clearAgentData, type TeamModel } from '@broto/types'

export type NameError = 'empty' | 'taken' | 'invalid'

export interface ModelTeamLine {
  modelo: string
  nome: string
  ligado: boolean
}

export const hasName = (names: string[], name: string) =>
  names.some((n) => n.toLowerCase() === name.trim().toLowerCase())

export const modelLines = (m: TeamModel): ModelTeamLine[] =>
  m.membros.map((x) => ({ modelo: x.nome, nome: x.nome, ligado: true }))

export const timeCompleto = (m: TeamModel, names: string[]) => m.membros.every((x) => hasName(names, x.nome))

export const enter = (l: ModelTeamLine, names: string[]) => l.ligado && !hasName(names, l.modelo)

export function nameError(lines: ModelTeamLine[], i: number, names: string[]): NameError | null {
  const line = lines[i]
  if (!line || !enter(line, names)) return null
  const name = line.nome.trim()
  if (!name) return 'empty'
  const other = lines.filter((l, j) => j !== i && enter(l, names)).map((l) => l.nome)
  if (hasName(names, name) || hasName(other, name)) return 'taken'
  try {
    clearAgentData({ nome: name })
  } catch {
    return 'invalid'
  }
  return null
}
