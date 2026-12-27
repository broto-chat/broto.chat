import { useState } from 'react'
import { api } from '../../client/api'
import { useT } from '../../common/i18n'
import { Icon } from '../../primitives/Icon'

export function DownloadConversation({
  ws,
  conversationId,
  threadId,
  empty,
  className,
  label,
  size = 15,
  withText = false,
}: {
  ws: string
  conversationId: string
  threadId: string | null
  empty: boolean
  className: string
  label: string
  size?: number
  withText?: boolean
}) {
  const { t } = useT()
  const [failed, setFailed] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const hint = empty ? t('chat.download.empty') : label
  return (
    <>
      <button
        type="button"
        className={className}
        aria-label={hint}
        title={hint}
        disabled={empty || downloading}
        onClick={() => {
          setFailed(false)
          setDownloading(true)
          api
            .baixaConversa(ws, conversationId, threadId ?? undefined)
            .catch(() => setFailed(true))
            .finally(() => setDownloading(false))
        }}
      >
        {withText ? <span>{label}</span> : <Icon name="download" size={size} />}
      </button>
      {failed && (
        <span className="exporta-erro" role="alert">
          {t('chat.download.failed')}
        </span>
      )}
    </>
  )
}
