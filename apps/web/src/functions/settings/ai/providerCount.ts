import type { Agent, AiAccount, Provider } from '@broto/types'
import { type Key, t } from '../../../common/i18n'

export type ListProvider = Exclude<Provider, 'demo'>

export const PROVIDER_ORDER: { id: ListProvider; nome: string | Key }[] = [
  { id: 'claude-code', nome: 'Claude' },
  { id: 'codex', nome: 'Codex' },
  { id: 'anthropic', nome: 'settings.ai.provider.anthropic' },
  { id: 'openai', nome: 'settings.ai.provider.openaiCompatible' },
  { id: 'ollama', nome: 'settings.ai.provider.local' },
]

export interface ProviderSummary {
  id: ListProvider
  nome: string
  contas: number
  agentes: number
  conectado: boolean
  atencao: 'invalida' | 'limite' | null
  texto: string
}

const count = (n: number, um: Key, several: Key) => t(n === 1 ? um : several, { n })

export function providerSummary(
  accounts: AiAccount[],
  agents: Agent[],
  extra: { claudeDetectado: boolean; chaves: ListProvider[] },
): ProviderSummary[] {
  return PROVIDER_ORDER.map(({ id, nome: nameKey }) => {
    const name = nameKey.startsWith('settings.') ? t(nameKey as Key) : nameKey
    const ofThis = accounts.filter((c) => c.provedor === id && !c.removidaEm)
    const active = ofThis.filter((c) => c.estado === 'active' || c.estado === 'limit')
    const use = agents.filter((a) => a.provedor === id).length
    const attention = ofThis.some((c) => c.estado === 'invalid')
      ? 'invalida'
      : active.length > 0 && active.every((c) => c.estado === 'limit')
        ? 'limite'
        : null
    const byOutside = (id === 'claude-code' && extra.claudeDetectado) || extra.chaves.includes(id)
    const connected = active.length > 0 || byOutside
    const parts = [
      ofThis.length
        ? count(ofThis.length, 'settings.ai.summary.accounts.one', 'settings.ai.summary.accounts.other')
        : byOutside
          ? id === 'claude-code'
            ? t('settings.ai.summary.detected')
            : t('settings.ai.summary.vaultKey')
          : t('settings.ai.summary.notConnected'),
      use ? count(use, 'settings.ai.summary.agentsUse.one', 'settings.ai.summary.agentsUse.other') : '',
    ].filter(Boolean)
    return {
      id,
      nome: name,
      contas: ofThis.length,
      agentes: use,
      conectado: connected,
      atencao: attention,
      texto: parts.join(' · '),
    }
  })
}
