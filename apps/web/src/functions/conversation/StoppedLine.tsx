import type { Part } from '@broto/types'
import { useState } from 'react'
import { api } from '../../client/api'
import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'

export function StoppedLine({ part }: { part: Extract<Part, { tipo: 'stopped' }> }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws)
  const mine = useAppState((e) => e.conta?.pessoa?.id === part.personId)
  const canAsk = useAppState((e) => e.conta?.pessoa?.id === part.askerId)
  const agent = useAppState((e) => e.painel?.agentes.find((a) => a.id === part.agentId)?.nome)
  const person = useAppState((e) => e.painel?.membros.find((p) => p.id === part.personId)?.nome)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const agente = agent ?? t('chat.msg.anAgent')
  const askAgain = async () => {
    if (!ws) return
    setSending(true)
    setError('')
    try {
      await api.pedeDeNovo(ws, part.runId)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSending(false)
    }
  }
  return (
    <div className="msg-sistema">
      <span>
        {mine
          ? t('chat.stopped.byYou', { agente })
          : t('chat.stopped.by', { pessoa: person ?? t('chat.msg.someone'), agente })}
      </span>
      {part.asked && <span> {t('chat.stopped.asked')}</span>}
      {!part.asked && canAsk && (
        <button type="button" className="link-botao" disabled={sending} onClick={askAgain}>
          {t('chat.stopped.again')}
        </button>
      )}
      {error && (
        <span className="msg-sistema-erro" role="alert">
          {error}
        </span>
      )}
    </div>
  )
}
