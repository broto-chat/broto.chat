import type { ContaIa } from '@broto/tipos'
import { t, useT } from '../../../comum/i18n'
import { Etiqueta, quando } from '../../../primitivas/base'

export function mascaraEmail(email: string | null | undefined): string {
  if (!email) return ''
  const [nome = '', dominio] = email.split('@')
  if (!dominio) return ''
  return `${nome.slice(0, 2)}•••@${dominio}`
}

export function detalheDaConta(c: ContaIa): string {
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

export function SeloConta({ conta }: { conta: ContaIa }) {
  const { t } = useT()
  if (conta.estado === 'limite')
    return (
      <Etiqueta papel="atencao" icone="aviso">
        {conta.limiteAte
          ? t('settings.ai.badge.limitUntil', { quando: quando(conta.limiteAte) })
          : t('settings.ai.badge.limit')}
      </Etiqueta>
    )
  if (conta.estado === 'invalida')
    return (
      <Etiqueta papel="erro" icone="aviso">
        {t('settings.ai.badge.refused')}
      </Etiqueta>
    )
  if (conta.estado === 'desativada')
    return <Etiqueta papel="neutro">{t('settings.ai.badge.paused')}</Etiqueta>
  return null
}
