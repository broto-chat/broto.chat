import { useState } from 'react'
import type { Account } from '../cliente/api'
import { useEstado } from '../cliente/store'
import { useT } from '../comum/i18n'

export const COMANDO_HTTPS =
  'curl -fsSL https://raw.githubusercontent.com/broto-chat/broto.chat/main/instalar.sh | sh -s -- --dominio your.domain.com'

export const mostraFaixaSemHttps = (conta: Account | null | undefined, workspaceId: string | undefined) =>
  Boolean(conta?.semHttps) && (conta?.workspaces ?? []).find((w) => w.id === workspaceId)?.cargo === 'owner'

export function CorpoFaixaSemHttps({ copiado, copia }: { copiado: boolean; copia: () => void }) {
  const { t } = useT()
  return (
    <div className="faixa-https" role="status">
      <div className="faixa-https-texto">
        <strong>{t('shell.noHttps.title')}</strong> {t('shell.noHttps.body')}
      </div>
      <div className="comando-maquina">
        <code>{COMANDO_HTTPS}</code>
        <button type="button" className="link-botao" onClick={copia}>
          {copiado ? t('shell.noHttps.copied') : t('shell.noHttps.copy')}
        </button>
      </div>
    </div>
  )
}

export function FaixaSemHttps() {
  const conta = useEstado((e) => e.conta)
  const ws = useEstado((e) => e.painel?.workspace.id)
  const [copiado, setCopiado] = useState(false)
  if (!mostraFaixaSemHttps(conta, ws)) return null
  return (
    <CorpoFaixaSemHttps
      copiado={copiado}
      copia={() => {
        navigator.clipboard?.writeText(COMANDO_HTTPS).then(() => {
          setCopiado(true)
          setTimeout(() => setCopiado(false), 1400)
        })
      }}
    />
  )
}
