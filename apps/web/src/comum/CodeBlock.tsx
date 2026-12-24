import { useState } from 'react'
import { useT } from './i18n'

export function CodeBlock({ linguagem, codigo }: { linguagem: string; codigo: string }) {
  const { t } = useT()
  const [copied, setCopied] = useState(false)
  return (
    <div className="bloco-codigo">
      <div className="bloco-codigo-topo">
        <span>{linguagem || t('common.code.label')}</span>
        <button
          type="button"
          onClick={() =>
            navigator.clipboard?.writeText(codigo).then(() => {
              setCopied(true)
              setTimeout(() => setCopied(false), 1600)
            })
          }
        >
          {copied ? t('common.code.copied') : t('common.code.copy')}
        </button>
      </div>
      <pre className="codigo">
        <code>{codigo}</code>
      </pre>
    </div>
  )
}
