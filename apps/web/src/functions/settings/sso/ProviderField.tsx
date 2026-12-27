import { type ReactNode, useState } from 'react'
import { useT } from '../../../common/i18n'
import { useAfter } from '../../../hooks/teamPackage'
import { Icon } from '../../../primitives/Icon'

export function ProviderField({
  title,
  note,
  integer = false,
  children,
}: {
  title: string
  note?: ReactNode
  integer?: boolean
  children: ReactNode
}) {
  return (
    <div className={`sso-campo ${integer ? 'inteiro' : ''}`}>
      <div className="sso-campo-topo">
        <span>{title}</span>
        {note && <small>{note}</small>}
      </div>
      <div className="sso-campo-corpo">{children}</div>
    </div>
  )
}

export function CopyValue({ value, label }: { value: string; label: string }) {
  const { t } = useT()
  const [copied, setCopied] = useState(false)
  useAfter(() => setCopied(false), copied ? 1400 : null, [copied])
  return (
    <>
      <input readOnly value={value} aria-label={label} onFocus={(e) => e.currentTarget.select()} />
      <button
        type="button"
        className="botao-icone sso-copiar"
        aria-label={copied ? t('settings.scim.copied') : `${t('settings.scim.copy')}: ${label}`}
        onClick={() => navigator.clipboard?.writeText(value).then(() => setCopied(true))}
      >
        <Icon name={copied ? 'ok' : 'copiar'} size={16} />
      </button>
    </>
  )
}
