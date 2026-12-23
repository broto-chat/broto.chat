import { comTextos } from './textosLazy'

export type PrecosDoWorkspace = Record<string, { entrada: number; saida: number }>

export const IDS_DE_PROVEDOR = ['demo', 'anthropic', 'openai', 'ollama', 'claude-code', 'codex'] as const
export type Provedor = (typeof IDS_DE_PROVEDOR)[number]

export const PROVEDORES: { id: Provedor; nome: string; local: boolean; modelos: string[] }[] = [
  { id: 'ollama', nome: 'Ollama (local)', local: true, modelos: ['llama3.2', 'qwen2.5', 'mistral'] },
  { id: 'claude-code', nome: 'Claude Code (local)', local: true, modelos: ['default'] },
  { id: 'codex', nome: 'Codex (local)', local: true, modelos: ['default'] },
  {
    id: 'anthropic',
    nome: 'Anthropic',
    local: false,
    modelos: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'],
  },
  comTextos(
    { id: 'openai' as const, local: false, modelos: ['gpt-5', 'gpt-5-mini'] },
    { nome: 'access.provider.openai' },
  ),
  comTextos({ id: 'demo' as const, local: true, modelos: ['demo'] }, { nome: 'access.provider.demo' }),
]

export type Esforco = 'low' | 'medium' | 'high'

export const PRECOS: Record<string, [number, number]> = {
  'claude-opus-5-5': [4, 20],
  'claude-sonnet-5-5': [2, 10],
  'claude-haiku-5-5': [0.1, 0.5],
  'gpt-5': [1.25, 10],
  'gpt-5-mini': [0.25, 2],
}

export const VERSAO_PRECOS = '2026-12b'

export function custo(
  provedor: Provedor,
  modelo: string,
  entrada: number,
  saida: number,
  precos?: PrecosDoWorkspace,
): number | null {
  if (provedor === 'ollama' || provedor === 'demo') return 0
  const proprio = precos?.[modelo]
  if (proprio) return (entrada * proprio.entrada + saida * proprio.saida) / 1_000_000
  const p = PRECOS[modelo]
  return p ? (entrada * p[0] + saida * p[1]) / 1_000_000 : null
}

export function custoParaLimite(
  provedor: Provedor,
  modelo: string,
  entrada: number,
  saida: number,
  precos?: PrecosDoWorkspace,
): number {
  const c = custo(provedor, modelo, entrada, saida, precos)
  if (c !== null) return c
  const maisCaro = Object.values(PRECOS).reduce((m, p) => (p[0] + p[1] > m[0] + m[1] ? p : m))
  return (entrada * maisCaro[0] + saida * maisCaro[1]) / 1_000_000
}

export const temPreco = (provedor: Provedor, modelo: string) =>
  provedor === 'ollama' || provedor === 'demo' || modelo in PRECOS
