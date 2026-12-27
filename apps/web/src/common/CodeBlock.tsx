import { useState } from 'react'
import { useT } from './i18n'

export function CodeBlock({ language, code }: { language: string; code: string }) {
  const { t } = useT()
  const [copied, setCopied] = useState(false)
  return (
    <div className="bloco-codigo">
      <div className="bloco-codigo-topo">
        <span>{language || t('common.code.label')}</span>
        <button
          type="button"
          onClick={() =>
            navigator.clipboard?.writeText(code).then(() => {
              setCopied(true)
              setTimeout(() => setCopied(false), 1600)
            })
          }
        >
          {copied ? t('common.code.copied') : t('common.code.copy')}
        </button>
      </div>
      <pre className="codigo">
        <code>{code}</code>
      </pre>
    </div>
  )
}
