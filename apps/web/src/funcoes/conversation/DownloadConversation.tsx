import { useState } from 'react'
import { api } from '../../cliente/api'
import { useT } from '../../comum/i18n'
import { Icon } from '../../primitivas/Icon'

export function DownloadConversation({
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
  const [failed, setFailed] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const hint = vazia ? t('chat.download.empty') : rotulo
  return (
    <>
      <button
        type="button"
        className={className}
        aria-label={hint}
        title={hint}
        disabled={vazia || downloading}
        onClick={() => {
          setFailed(false)
          setDownloading(true)
          api
            .baixaConversa(ws, conversaId, threadId ?? undefined)
            .catch(() => setFailed(true))
            .finally(() => setDownloading(false))
        }}
      >
        {comTexto ? <span>{rotulo}</span> : <Icon nome="download" tamanho={tamanho} />}
      </button>
      {failed && (
        <span className="exporta-erro" role="alert">
          {t('chat.download.failed')}
        </span>
      )}
    </>
  )
}
