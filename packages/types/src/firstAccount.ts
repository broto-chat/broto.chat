import type { AiAccount } from './aiAccounts'
import { PROVIDERS, type Provider } from './providers'

export interface Brain {
  provedor: Provider
  modelo: string
}

export interface MovedAgent {
  id: string
  nome: string
}

export type DemoMissing = 'model' | 'noModels' | 'refused' | 'signedOut' | 'limit'

export interface DemoPending {
  missing: DemoMissing
  accountId: string
  apelido: string
  models: string[]
  until: number | null
}

export interface LeaveDemoResult {
  moved: MovedAgent[]
  pending: DemoPending | null
}

export function brainOfAccount(
  account: Pick<AiAccount, 'provedor' | 'modelo' | 'enderecoBase'>,
  chosen?: string,
): Brain | null {
  const { provedor, enderecoBase } = account
  const modelo = chosen || account.modelo
  if (provedor === 'ollama') return modelo ? { provedor, modelo } : null
  if (provedor === 'claude-code' || provedor === 'codex') return { provedor, modelo: 'default' }
  if (enderecoBase) return modelo ? { provedor, modelo } : null
  if (provedor === 'anthropic') return { provedor, modelo: chosen || 'claude-sonnet-5-5' }
  const first = chosen || PROVIDERS.find((p) => p.id === provedor)?.modelos[0]
  return first ? { provedor: 'openai', modelo: first } : null
}
