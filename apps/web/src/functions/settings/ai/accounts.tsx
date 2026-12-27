import type { AiAccount } from '@broto/types'
import { t, useT } from '../../../common/i18n'
import { Label, when } from '../../../primitives/base'

export function emailMask(email: string | null | undefined): string {
  if (!email) return ''
  const [name = '', domain] = email.split('@')
  if (!domain) return ''
  return `${name.slice(0, 2)}•••@${domain}`
}

export function accountDetail(c: AiAccount): string {
  const type =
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
  const where = c.enderecoBase ? c.enderecoBase.replace(/^https?:\/\//, '').replace(/\/.*$/, '') : ''
  return [type, c.plano, emailMask(c.email), where, c.modelo].filter(Boolean).join(' · ')
}

export function AccountBadge({ account }: { account: AiAccount }) {
  const { t } = useT()
  if (account.estado === 'limit')
    return (
      <Label kind="atencao" icon="aviso">
        {account.limiteAte
          ? t('settings.ai.badge.limitUntil', { quando: when(account.limiteAte) })
          : t('settings.ai.badge.limit')}
      </Label>
    )
  if (account.estado === 'invalid')
    return (
      <Label kind="erro" icon="aviso">
        {t('settings.ai.badge.refused')}
      </Label>
    )
  if (account.estado === 'disabled') return <Label kind="neutro">{t('settings.ai.badge.paused')}</Label>
  return null
}
