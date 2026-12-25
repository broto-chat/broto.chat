import { withTexts } from './lazyTexts'

export type WorkspacePrices = Record<string, { entrada: number; saida: number }>

export const PROVIDER_IDS = ['demo', 'anthropic', 'openai', 'ollama', 'claude-code', 'codex'] as const
export type Provider = (typeof PROVIDER_IDS)[number]

export const PROVIDERS: { id: Provider; nome: string; local: boolean; modelos: string[] }[] = [
  { id: 'ollama', nome: 'Ollama (local)', local: true, modelos: ['llama3.2', 'qwen2.5', 'mistral'] },
  { id: 'claude-code', nome: 'Claude Code (local)', local: true, modelos: ['default'] },
  { id: 'codex', nome: 'Codex (local)', local: true, modelos: ['default'] },
  {
    id: 'anthropic',
    nome: 'Anthropic',
    local: false,
    modelos: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'],
  },
  withTexts(
    { id: 'openai' as const, local: false, modelos: ['gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6-luna'] },
    { nome: 'access.provider.openai' },
  ),
  withTexts({ id: 'demo' as const, local: true, modelos: ['demo'] }, { nome: 'access.provider.demo' }),
]

export type Effort = 'low' | 'medium' | 'high'

export const PRICES: Record<string, [number, number]> = {
  'claude-opus-5-5': [4, 20],
  'claude-sonnet-5-5': [2, 10],
  'claude-haiku-5-5': [0.1, 0.5],
  'gpt-5': [1.25, 10],
  'gpt-5-mini': [0.25, 2],
  'gpt-6.2-sol': [2, 10],
  'gpt-6.1-terra': [1, 5],
  'gpt-6-luna': [0.1, 0.5],
}

export const RETIRED_OPENAI_MODELS: Record<string, string> = {
  'gpt-5': 'gpt-6.2-sol',
  'gpt-5-2025-08-07': 'gpt-6.2-sol',
  'gpt-5-mini': 'gpt-6.1-terra',
  'gpt-5-mini-2025-08-07': 'gpt-6.1-terra',
  'gpt-5-nano': 'gpt-6-luna',
  'gpt-5-nano-2025-08-07': 'gpt-6-luna',
  'gpt-5-pro': 'gpt-6.2-sol',
  'gpt-5-pro-2025-10-06': 'gpt-6.2-sol',
}

export const PRICE_VERSION = '2026-12c'

export function cost(
  provider: Provider,
  model: string,
  input: number,
  output: number,
  prices?: WorkspacePrices,
): number | null {
  if (provider === 'ollama' || provider === 'demo') return 0
  const own = prices?.[model]
  if (own) return (input * own.entrada + output * own.saida) / 1_000_000
  const p = PRICES[model]
  return p ? (input * p[0] + output * p[1]) / 1_000_000 : null
}

export function costForLimit(
  provider: Provider,
  model: string,
  input: number,
  output: number,
  prices?: WorkspacePrices,
): number {
  const c = cost(provider, model, input, output, prices)
  if (c !== null) return c
  const moreExpensive = Object.values(PRICES).reduce((m, p) => (p[0] + p[1] > m[0] + m[1] ? p : m))
  return (input * moreExpensive[0] + output * moreExpensive[1]) / 1_000_000
}

export const hasPrice = (provider: Provider, model: string) =>
  provider === 'ollama' || provider === 'demo' || model in PRICES
