import { useState } from 'react'
import type { Account } from '../client/api'
import { useAppState } from '../client/store'
import { useT } from '../common/i18n'

export const HTTPS_COMMAND =
  'curl -fsSL https://raw.githubusercontent.com/broto-chat/broto.chat/main/instalar.sh | sh -s -- --dominio your.domain.com'

export const showRangeWithoutHttps = (account: Account | null | undefined, workspaceId: string | undefined) =>
  Boolean(account?.semHttps) &&
  (account?.workspaces ?? []).find((w) => w.id === workspaceId)?.cargo === 'owner'

export function RangeBodyWithoutHttps({ copiado, copia }: { copiado: boolean; copia: () => void }) {
  const { t } = useT()
  return (
    <div className="faixa-https" role="status">
      <div className="faixa-https-texto">
        <strong>{t('shell.noHttps.title')}</strong> {t('shell.noHttps.body')}
      </div>
      <div className="comando-maquina">
        <code>{HTTPS_COMMAND}</code>
        <button type="button" className="link-botao" onClick={copia}>
          {copiado ? t('shell.noHttps.copied') : t('shell.noHttps.copy')}
        </button>
      </div>
    </div>
  )
}

export function RangeWithoutHttps() {
  const account = useAppState((e) => e.conta)
  const ws = useAppState((e) => e.painel?.workspace.id)
  const [copied, setCopied] = useState(false)
  if (!showRangeWithoutHttps(account, ws)) return null
  return (
    <RangeBodyWithoutHttps
      copiado={copied}
      copia={() => {
        navigator.clipboard?.writeText(HTTPS_COMMAND).then(() => {
          setCopied(true)
          setTimeout(() => setCopied(false), 1400)
        })
      }}
    />
  )
}
