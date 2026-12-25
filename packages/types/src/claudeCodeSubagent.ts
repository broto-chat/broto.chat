import { PROVIDERS, type Provider } from './providers'
import { englishGroupKeys } from './renamedTools'
import { englishValue } from './renamedValues'
import type { Access } from './tools'

export type PackageAccesses = Record<string, Access>

const COMMANDS = new Set(['bash', 'bashoutput', 'killshell', 'killbash'])
const WRITE_FILES = new Set(['edit', 'multiedit', 'write', 'notebookedit'])
const READ_FILES = new Set(['read', 'grep', 'glob', 'ls', 'notebookread'])
const WEB = new Set(['webfetch', 'websearch'])
const WITHOUT_ROLE_HERE = new Set([
  'task',
  'agent',
  'todowrite',
  'todoread',
  'exitplanmode',
  'skill',
  'slashcommand',
])

export function subagentAccesses(tools: string | undefined): {
  acessos: PackageAccesses
  apps: string[]
  semEquivalente: string[]
} {
  const names = (tools ?? '')
    .replace(/^\[|\]$/g, '')
    .split(/[,\s]+/)
    .map((t) => t.trim().replace(/^["']|["']$/g, ''))
    .filter(Boolean)
  if (!names.length || names.includes('*'))
    return {
      acessos: { comandos: 'write', arquivos: 'write', web: 'read' },
      apps: [],
      semEquivalente: [],
    }
  const has = (group: Set<string>) => names.some((n) => group.has(n.toLowerCase()))
  const apps = [
    ...new Set(names.filter((n) => n.startsWith('mcp__')).map((n) => n.split('__')[1] ?? n)),
  ].filter(Boolean)
  const known = new Set([...COMMANDS, ...WRITE_FILES, ...READ_FILES, ...WEB, ...WITHOUT_ROLE_HERE])
  return {
    acessos: {
      comandos: has(COMMANDS) ? 'write' : 'none',
      arquivos: has(WRITE_FILES) ? 'write' : has(READ_FILES) ? 'read' : 'none',
      web: has(WEB) ? 'read' : 'none',
    },
    apps,
    semEquivalente: names.filter((n) => !n.startsWith('mcp__') && !known.has(n.toLowerCase())),
  }
}

const ALIASES = ['opus', 'sonnet', 'haiku']

export function subagentModel(
  model: string | null | undefined,
  provider: Provider,
  providerModels: string[] = PROVIDERS.find((p) => p.id === provider)?.modelos ?? [],
): string | null {
  const m = (model ?? '').trim().toLowerCase()
  if (!m || m === 'inherit') return null
  if (provider === 'claude-code') return ALIASES.includes(m) || m.startsWith('claude-') ? m : null
  if (provider !== 'anthropic') return null
  if (providerModels.includes(m)) return m
  return ALIASES.includes(m) ? (providerModels.find((x) => x.includes(`-${m}-`)) ?? null) : null
}

const PACKAGE_GROUPS = ['comandos', 'arquivos', 'web'] as const
const LEVELS: Access[] = ['none', 'read', 'write']

export function packageAccesses(raw: Record<string, unknown>): PackageAccesses {
  const accesses: PackageAccesses = {}
  const given = englishGroupKeys(raw)
  for (const g of PACKAGE_GROUPS) {
    const v = englishValue('agents.access', given[g])
    if (typeof v === 'string' && LEVELS.includes(v as Access)) accesses[g] = v as Access
  }
  return accesses
}

export function accessSummary(accesses: PackageAccesses | undefined): string {
  if (!accesses) return ''
  const part = (g: string, name: string) =>
    accesses[g] === 'write'
      ? name
      : accesses[g] === 'read'
        ? `${name} para ler`
        : accesses[g]
          ? `sem ${name}`
          : ''
  return [part('comandos', 'terminal'), part('arquivos', 'arquivos'), part('web', 'internet')]
    .filter(Boolean)
    .join(', ')
}
