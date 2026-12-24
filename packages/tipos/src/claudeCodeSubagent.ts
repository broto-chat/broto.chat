import type { Acesso } from './ferramentas'
import { PROVEDORES, type Provedor } from './provedores'

export type AcessosDoPacote = Record<string, Acesso>

const COMANDOS = new Set(['bash', 'bashoutput', 'killshell', 'killbash'])
const ESCREVE_ARQUIVOS = new Set(['edit', 'multiedit', 'write', 'notebookedit'])
const LE_ARQUIVOS = new Set(['read', 'grep', 'glob', 'ls', 'notebookread'])
const WEB = new Set(['webfetch', 'websearch'])
const SEM_PAPEL_AQUI = new Set([
  'task',
  'agent',
  'todowrite',
  'todoread',
  'exitplanmode',
  'skill',
  'slashcommand',
])

export function acessosDoSubagente(tools: string | undefined): {
  acessos: AcessosDoPacote
  apps: string[]
  semEquivalente: string[]
} {
  const nomes = (tools ?? '')
    .replace(/^\[|\]$/g, '')
    .split(/[,\s]+/)
    .map((t) => t.trim().replace(/^["']|["']$/g, ''))
    .filter(Boolean)
  if (!nomes.length || nomes.includes('*'))
    return {
      acessos: { comandos: 'escrever', arquivos: 'escrever', web: 'ler' },
      apps: [],
      semEquivalente: [],
    }
  const tem = (grupo: Set<string>) => nomes.some((n) => grupo.has(n.toLowerCase()))
  const apps = [
    ...new Set(nomes.filter((n) => n.startsWith('mcp__')).map((n) => n.split('__')[1] ?? n)),
  ].filter(Boolean)
  const conhecidos = new Set([...COMANDOS, ...ESCREVE_ARQUIVOS, ...LE_ARQUIVOS, ...WEB, ...SEM_PAPEL_AQUI])
  return {
    acessos: {
      comandos: tem(COMANDOS) ? 'escrever' : 'nenhum',
      arquivos: tem(ESCREVE_ARQUIVOS) ? 'escrever' : tem(LE_ARQUIVOS) ? 'ler' : 'nenhum',
      web: tem(WEB) ? 'ler' : 'nenhum',
    },
    apps,
    semEquivalente: nomes.filter((n) => !n.startsWith('mcp__') && !conhecidos.has(n.toLowerCase())),
  }
}

const APELIDOS = ['opus', 'sonnet', 'haiku']

export function modeloDoSubagente(
  model: string | null | undefined,
  provedor: Provedor,
  modelosDoProvedor: string[] = PROVEDORES.find((p) => p.id === provedor)?.modelos ?? [],
): string | null {
  const m = (model ?? '').trim().toLowerCase()
  if (!m || m === 'inherit') return null
  if (provedor === 'claude-code') return APELIDOS.includes(m) || m.startsWith('claude-') ? m : null
  if (provedor !== 'anthropic') return null
  if (modelosDoProvedor.includes(m)) return m
  return APELIDOS.includes(m) ? (modelosDoProvedor.find((x) => x.includes(`-${m}-`)) ?? null) : null
}

const GRUPOS_DO_PACOTE = ['comandos', 'arquivos', 'web'] as const
const NIVEIS: Acesso[] = ['nenhum', 'ler', 'escrever']

export function acessosDoPacote(bruto: Record<string, unknown>): AcessosDoPacote {
  const acessos: AcessosDoPacote = {}
  for (const g of GRUPOS_DO_PACOTE) {
    const v = bruto[g]
    if (typeof v === 'string' && NIVEIS.includes(v as Acesso)) acessos[g] = v as Acesso
  }
  return acessos
}

export function resumoDosAcessos(acessos: AcessosDoPacote | undefined): string {
  if (!acessos) return ''
  const parte = (g: string, nome: string) =>
    acessos[g] === 'escrever'
      ? nome
      : acessos[g] === 'ler'
        ? `${nome} para ler`
        : acessos[g]
          ? `sem ${nome}`
          : ''
  return [parte('comandos', 'terminal'), parte('arquivos', 'arquivos'), parte('web', 'internet')]
    .filter(Boolean)
    .join(', ')
}
