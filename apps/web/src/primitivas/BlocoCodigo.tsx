import { useState } from 'react'
import { useT } from '../comum/i18n'

export function BlocoCodigo({ linguagem, codigo }: { linguagem: string; codigo: string }) {
  const { t } = useT()
  const [copiado, setCopiado] = useState(false)
  return (
    <div className="bloco-codigo">
      <div className="bloco-codigo-topo">
        <span>{linguagem || t('common.code.label')}</span>
        <button
          type="button"
          onClick={() =>
            navigator.clipboard?.writeText(codigo).then(() => {
              setCopiado(true)
              setTimeout(() => setCopiado(false), 1600)
            })
          }
        >
          {copiado ? t('common.code.copied') : t('common.code.copy')}
        </button>
      </div>
      <pre className="codigo">
        <code>{codigo}</code>
      </pre>
    </div>
  )
}
