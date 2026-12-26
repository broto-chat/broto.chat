import { type ReactNode, useState } from 'react'
import { useT } from '../../../common/i18n'
import { useAfter } from '../../../hooks/teamPackage'
import { Icon } from '../../../primitives/Icon'

export function ProviderField({
  titulo,
  nota,
  inteiro = false,
  children,
}: {
  titulo: string
  nota?: ReactNode
  inteiro?: boolean
  children: ReactNode
}) {
  return (
    <div className={`sso-campo ${inteiro ? 'inteiro' : ''}`}>
      <div className="sso-campo-topo">
        <span>{titulo}</span>
        {nota && <small>{nota}</small>}
      </div>
      <div className="sso-campo-corpo">{children}</div>
    </div>
  )
}

export function CopyValue({ valor, rotulo }: { valor: string; rotulo: string }) {
  const { t } = useT()
  const [copied, setCopied] = useState(false)
  useAfter(() => setCopied(false), copied ? 1400 : null, [copied])
  return (
    <>
      <input readOnly value={valor} aria-label={rotulo} onFocus={(e) => e.currentTarget.select()} />
      <button
        type="button"
        className="botao-icone sso-copiar"
        aria-label={copied ? t('settings.scim.copied') : `${t('settings.scim.copy')}: ${rotulo}`}
        onClick={() => navigator.clipboard?.writeText(valor).then(() => setCopied(true))}
      >
        <Icon nome={copied ? 'ok' : 'copiar'} tamanho={16} />
      </button>
    </>
  )
}
