import type { Id } from './id'
import { withTexts } from './lazyTexts'

export type Access = 'none' | 'read' | 'write'

const GROUP_DEFAULT: [string, Access][] = [
  ['arquivos', 'write'],
  ['comandos', 'none'],
  ['web', 'read'],
  ['tarefas', 'write'],
  ['memoria', 'write'],
  ['computador', 'write'],
  ['cofre', 'read'],
  ['wiki', 'write'],
  ['conversas', 'write'],
  ['gestao', 'none'],
]

export const TOOL_GROUPS: { id: string; nome: string; descricao: string; padrao: Access }[] =
  GROUP_DEFAULT.map(([id, defaultValue]) =>
    withTexts(
      { id, padrao: defaultValue },
      { nome: `access.tools.${id}.name`, descricao: `access.tools.${id}.desc` },
    ),
  )

const ONLY_BY_CHOICE = new Set(['gestao'])

export const DEFAULT_ACCESSES: Record<string, Access> = Object.fromEntries(
  TOOL_GROUPS.filter((g) => !ONLY_BY_CHOICE.has(g.id)).map((g) => [g.id, g.padrao]),
)

export function effectiveAccess(
  agent: { id: Id; acessos: Record<string, Access> },
  group: string,
  mainId: Id | null,
): Access {
  const defined = agent.acessos[group]
  if (defined) return defined
  if (group === 'gestao') return agent.id === mainId ? 'write' : 'none'
  return TOOL_GROUPS.find((g) => g.id === group)?.padrao ?? 'none'
}

export function raisesManagement(
  agent: { id: Id; acessos: Record<string, Access> },
  next: Record<string, Access>,
  mainId: Id | null,
): boolean {
  const level = effectiveAccess({ id: agent.id, acessos: next }, 'gestao', mainId)
  return level !== 'none' && level !== effectiveAccess(agent, 'gestao', mainId)
}

export function editsManagerPrompt(
  agent: { id: Id; acessos: Record<string, Access>; funcao: string; instrucoes: string },
  next: { funcao?: string; instrucoes?: string },
  mainId: Id | null,
): boolean {
  if (effectiveAccess(agent, 'gestao', mainId) === 'none') return false
  return (['funcao', 'instrucoes'] as const).some((k) => next[k] !== undefined && next[k] !== agent[k])
}
