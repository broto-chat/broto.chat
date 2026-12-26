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

export function brainOfAccount(
  account: Pick<AiAccount, 'provedor' | 'modelo' | 'enderecoBase'>,
): Brain | null {
  const { provedor, modelo, enderecoBase } = account
  if (provedor === 'ollama') return modelo ? { provedor, modelo } : null
  if (provedor === 'claude-code' || provedor === 'codex') return { provedor, modelo: 'default' }
  if (provedor === 'anthropic') return { provedor, modelo: 'claude-sonnet-5-5' }
  if (enderecoBase) return null
  const first = PROVIDERS.find((p) => p.id === provedor)?.modelos[0]
  return first ? { provedor: 'openai', modelo: first } : null
}
