import type { AiAccount, Id, Provider } from '@broto/types'
import { environmentFor } from './composition/aiAccounts'
import type { RouteContext } from './http/context'

const OLLAMA_WAIT_MS = 600

export type BrainSources = Pick<RouteContext, 'db' | 'cfg' | 'chaves' | 'ambiente' | 'loginsClaude'>

const usable = (accounts: AiAccount[]) => accounts.some((x) => x.estado === 'active' || x.estado === 'limit')

async function firstOllamaModel(url: string) {
  const tags = await fetch(`${url}/api/tags`, { signal: AbortSignal.timeout(OLLAMA_WAIT_MS) })
    .then((r) => (r.ok ? (r.json() as Promise<{ models?: { name: string }[] }>) : null))
    .catch(() => null)
  return tags?.models?.[0]?.name
}

export async function bestBrain(
  { db, cfg, chaves, ambiente, loginsClaude }: BrainSources,
  ws: Id,
  onlyLocal = false,
): Promise<{ provedor: Provider; modelo: string }> {
  if (!onlyLocal) {
    const accountsOf = (provider: Provider) =>
      db.aiAccounts(ws).filter((x) => x.provedor === provider && x.estado !== 'disabled')
    const hasKey = Boolean(
      chaves.get(`${ws}:ANTHROPIC_API_KEY`) || environmentFor(db, ambiente, chaves, ws).ANTHROPIC_API_KEY,
    )
    if (hasKey || usable(accountsOf('anthropic')))
      return { provedor: 'anthropic', modelo: 'claude-sonnet-5-5' }
    const claude = accountsOf('claude-code')
    if (claude.length ? usable(claude) : db.hasServerOwner(ws) && (await loginsClaude.serverStatus()).logado)
      return { provedor: 'claude-code', modelo: 'default' }
  }
  const model = await firstOllamaModel(chaves.get(`${ws}:OLLAMA_URL`) || cfg.OLLAMA_URL)
  return model ? { provedor: 'ollama', modelo: model } : { provedor: 'demo', modelo: 'demo' }
}
