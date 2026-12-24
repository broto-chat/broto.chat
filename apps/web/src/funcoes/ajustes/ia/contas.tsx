import type { AiAccount } from '@broto/types'
import { t, useT } from '../../../comum/i18n'
import { Etiqueta, quando } from '../../../primitivas/base'

export function mascaraEmail(email: string | null | undefined): string {
  if (!email) return ''
  const [nome = '', dominio] = email.split('@')
  if (!dominio) return ''
  return `${nome.slice(0, 2)}•••@${dominio}`
}

export function detalheDaConta(c: AiAccount): string {
  const tipo =
    c.provedor === 'claude-code'
      ? t('settings.ai.account.claude')
      : c.provedor === 'codex'
        ? c.ultimos4
          ? t('settings.ai.account.codexKey')
          : t('settings.ai.account.codexChatgpt')
        : c.provedor === 'anthropic'
          ? t('settings.ai.account.anthropicKey')
          : c.provedor === 'openai'
            ? c.enderecoBase
              ? t('settings.ai.account.openaiCompatible')
              : t('settings.ai.account.openaiKey')
            : t('settings.ai.account.local')
  const onde = c.enderecoBase ? c.enderecoBase.replace(/^https?:\/\//, '').replace(/\/.*$/, '') : ''
  return [tipo, c.plano, mascaraEmail(c.email), onde, c.modelo].filter(Boolean).join(' · ')
}

export function SeloConta({ conta }: { conta: AiAccount }) {
  const { t } = useT()
  if (conta.estado === 'limit')
    return (
      <Etiqueta papel="atencao" icone="aviso">
        {conta.limiteAte
          ? t('settings.ai.badge.limitUntil', { quando: quando(conta.limiteAte) })
          : t('settings.ai.badge.limit')}
      </Etiqueta>
    )
  if (conta.estado === 'invalid')
    return (
      <Etiqueta papel="erro" icone="aviso">
        {t('settings.ai.badge.refused')}
      </Etiqueta>
    )
  if (conta.estado === 'disabled') return <Etiqueta papel="neutro">{t('settings.ai.badge.paused')}</Etiqueta>
  return null
}
