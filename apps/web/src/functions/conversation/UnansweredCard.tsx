import type { Part } from '@broto/types'
import { useState } from 'react'
import { api } from '../../client/api'
import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { Button } from '../../primitives/base'
import { Icon } from '../../primitives/Icon'

export function UnansweredCard({
  part,
  withText,
  withSteps,
}: {
  part: Extract<Part, { tipo: 'unanswered' }>
  withText: boolean
  withSteps: boolean
}) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws)
  const canAsk = useAppState((e) => e.conta?.pessoa?.id === part.askerId)
  const agent = useAppState((e) => e.painel?.agentes.find((a) => a.id === part.agentId)?.nome)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState(false)
  const askAgain = async () => {
    if (!ws) return
    setSending(true)
    setError(false)
    try {
      await api.pedeDeNovo(ws, part.runId)
    } catch {
      setError(true)
    } finally {
      setSending(false)
    }
  }
  const goesOn = withText || withSteps
  return (
    <div className="sem-resposta">
      <Icon nome="aviso" tamanho={16} />
      <div className="sem-resposta-corpo">
        <strong>
          {part.cut ? t('chat.empty.cut') : t('chat.empty.title', { agente: agent ?? t('chat.msg.anAgent') })}
        </strong>
        {!part.cut && withSteps && <span className="sem-resposta-detalhe">{t('chat.empty.steps')}</span>}
        {part.asked && (
          <span className="sem-resposta-detalhe">
            {goesOn ? t('chat.empty.continued') : t('chat.stopped.asked')}
          </span>
        )}
        {error && !part.asked && (
          <span className="msg-sistema-erro" role="alert">
            {t('chat.empty.failed')}
          </span>
        )}
        {!part.asked && canAsk && (
          <Button pequeno disabled={sending} onClick={askAgain}>
            {sending ? t('chat.empty.sending') : goesOn ? t('chat.empty.continue') : t('chat.stopped.again')}
          </Button>
        )}
      </div>
    </div>
  )
}
