import { useState } from 'react'
import { useRelogio } from '../ganchos/tempo'
import { copyText } from './copyText'
import { useT } from './i18n'

export type CopyStatus = 'idle' | 'copied' | 'failed'

const LABEL = {
  idle: 'common.code.copy',
  copied: 'common.code.copied',
  failed: 'common.code.copyFailed',
} as const

export function CodeBlockView({
  language,
  code,
  status,
  onCopy,
}: {
  language: string
  code: string
  status: CopyStatus
  onCopy: () => void
}) {
  const { t } = useT()
  return (
    <div className="bloco-codigo">
      <div className="bloco-codigo-topo">
        <span>{language || t('common.code.label')}</span>
        <button type="button" onClick={onCopy}>
          <span aria-live="polite">{t(LABEL[status])}</span>
        </button>
      </div>
      <pre className="codigo">
        <code>{code}</code>
      </pre>
    </div>
  )
}

export function BlocoCodigo({ linguagem, codigo }: { linguagem: string; codigo: string }) {
  const [status, setStatus] = useState<CopyStatus>('idle')
  const { agenda } = useRelogio()
  const copy = async () => {
    setStatus((await copyText(codigo)) ? 'copied' : 'failed')
    agenda(() => setStatus('idle'), 1600)
  }
  return <CodeBlockView language={linguagem} code={codigo} status={status} onCopy={copy} />
}
