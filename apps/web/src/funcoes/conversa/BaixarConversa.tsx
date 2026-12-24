import { useState } from 'react'
import { api } from '../../cliente/api'
import { useT } from '../../comum/i18n'
import { Icone } from '../../primitivas/Icone'

export function BaixarConversa({
  ws,
  conversaId,
  threadId,
  vazia,
  className,
  rotulo,
  tamanho = 15,
  comTexto = false,
}: {
  ws: string
  conversaId: string
  threadId: string | null
  vazia: boolean
  className: string
  rotulo: string
  tamanho?: number
  comTexto?: boolean
}) {
  const { t } = useT()
  const [falhou, setFalhou] = useState(false)
  const [baixando, setBaixando] = useState(false)
  const dica = vazia ? t('chat.download.empty') : rotulo
  return (
    <>
      <button
        type="button"
        className={className}
        aria-label={dica}
        title={dica}
        disabled={vazia || baixando}
        onClick={() => {
          setFalhou(false)
          setBaixando(true)
          api
            .baixaConversa(ws, conversaId, threadId ?? undefined)
            .catch(() => setFalhou(true))
            .finally(() => setBaixando(false))
        }}
      >
        {comTexto ? <span>{rotulo}</span> : <Icone nome="download" tamanho={tamanho} />}
      </button>
      {falhou && (
        <span className="exporta-erro" role="alert">
          {t('chat.download.failed')}
        </span>
      )}
    </>
  )
}
