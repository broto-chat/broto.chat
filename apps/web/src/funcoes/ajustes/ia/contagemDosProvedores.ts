import type { Agent, AiAccount, Provider } from '@broto/tipos'
import { type Chave, t } from '../../../comum/i18n'

export type ProvedorDaLista = Exclude<Provider, 'demo'>

export const ORDEM_DOS_PROVEDORES: { id: ProvedorDaLista; nome: string | Chave }[] = [
  { id: 'claude-code', nome: 'Claude' },
  { id: 'codex', nome: 'Codex' },
  { id: 'anthropic', nome: 'settings.ai.provider.anthropic' },
  { id: 'openai', nome: 'settings.ai.provider.openaiCompatible' },
  { id: 'ollama', nome: 'settings.ai.provider.local' },
]

export interface ResumoDoProvedor {
  id: ProvedorDaLista
  nome: string
  contas: number
  agentes: number
  conectado: boolean
  atencao: 'invalida' | 'limite' | null
  texto: string
}

const quantos = (n: number, um: Chave, varios: Chave) => t(n === 1 ? um : varios, { n })

export function resumoDosProvedores(
  contas: AiAccount[],
  agentes: Agent[],
  extra: { claudeDetectado: boolean; chaves: ProvedorDaLista[] },
): ResumoDoProvedor[] {
  return ORDEM_DOS_PROVEDORES.map(({ id, nome: chaveDoNome }) => {
    const nome = chaveDoNome.startsWith('settings.') ? t(chaveDoNome as Chave) : chaveDoNome
    const deste = contas.filter((c) => c.provedor === id && !c.removidaEm)
    const ativas = deste.filter((c) => c.estado === 'active' || c.estado === 'limit')
    const usam = agentes.filter((a) => a.provedor === id).length
    const atencao = deste.some((c) => c.estado === 'invalid')
      ? 'invalida'
      : ativas.length > 0 && ativas.every((c) => c.estado === 'limit')
        ? 'limite'
        : null
    const porFora = (id === 'claude-code' && extra.claudeDetectado) || extra.chaves.includes(id)
    const conectado = ativas.length > 0 || porFora
    const partes = [
      deste.length
        ? quantos(deste.length, 'settings.ai.summary.accounts.one', 'settings.ai.summary.accounts.other')
        : porFora
          ? id === 'claude-code'
            ? t('settings.ai.summary.detected')
            : t('settings.ai.summary.vaultKey')
          : t('settings.ai.summary.notConnected'),
      usam ? quantos(usam, 'settings.ai.summary.agentsUse.one', 'settings.ai.summary.agentsUse.other') : '',
    ].filter(Boolean)
    return { id, nome, contas: deste.length, agentes: usam, conectado, atencao, texto: partes.join(' · ') }
  })
}
