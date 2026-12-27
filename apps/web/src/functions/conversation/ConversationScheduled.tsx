import { type RefObject, useState } from 'react'
import { api, type Scheduled } from '../../client/api'
import { currentLanguage, t, useT } from '../../common/i18n'
import { useLoad } from '../../hooks/load'
import { Icon } from '../../primitives/Icon'
import { noticesNotify, notifyError } from '../../primitives/Notices'
import { cancelScheduled } from './cancelScheduled'
import type { FieldHandle } from './DraftField'

const whenExit = (ts: number) => {
  const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const hour = new Intl.DateTimeFormat(currentLanguage(), { hour: '2-digit', minute: '2-digit' }).format(
    new Date(ts),
  )
  const days = Math.round((day(new Date(ts)) - day(new Date())) / 86_400_000)
  if (days === 0) return t('chat.scheduled.today', { hora: hour })
  if (days === 1) return t('chat.scheduled.tomorrow', { hora: hour })
  return whenExitLong(ts)
}

const whenExitLong = (ts: number) =>
  new Intl.DateTimeFormat(currentLanguage(), {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts))

export function ConversationScheduled({
  ws,
  conversationId,
  threadId,
  field,
}: {
  ws: string
  conversationId: string
  threadId: string | null
  field: RefObject<FieldHandle | null>
}) {
  const { t } = useT()
  const [list, setList] = useState<Scheduled[]>([])
  useLoad(
    (alive) =>
      api
        .agendadas(ws)
        .then((l) => {
          if (alive()) setList(l)
        })
        .catch(() => {}),
    [ws],
    { aviso: (a) => a.tipo === 'agendada' },
  )
  const fromHere = list.filter(
    (a) =>
      a.conversaId === conversationId &&
      a.threadId === threadId &&
      (a.estado === 'scheduled' || (a.estado === 'failed' && Date.now() - a.quando < 86_400_000)),
  )
  const cancel = (a: Scheduled) =>
    cancelScheduled({
      cancel: () => api.cancelaAgendada(ws, a.id),
      restore: () => api.restauraAgendada(ws, a.id),
      receive: () => field.current?.receive(conversationId, threadId, a.texto) ?? false,
      returned: () => noticesNotify(t('chat.scheduled.returned')),
      offerUndo: (undo) => noticesNotify(t('chat.scheduled.canceled'), { desfazer: undo }),
      failed: notifyError,
    })
  if (!fromHere.length) return null
  return (
    <ul className="agendadas" aria-label={t('chat.scheduled.label')}>
      {fromHere.map((a) => (
        <li key={a.id} className={`agendada ${a.estado}`}>
          <Icon name={a.estado === 'failed' ? 'aviso' : 'relogio'} size={13} />
          <span className="agendada-quando">
            {a.estado === 'failed'
              ? t('chat.scheduled.failed', { motivo: a.motivo ?? t('chat.scheduled.error') })
              : t('chat.scheduled.goesOut', { quando: whenExit(a.quando) })}
          </span>
          <span className="agendada-texto" title={a.texto}>
            {a.texto}
          </span>
          {a.estado === 'failed' && (
            <button
              type="button"
              className="botao botao-fantasma botao-p agendada-acao"
              onClick={() => {
                api.tentaAgendadaDeNovo(ws, a.id).catch(() => {})
              }}
            >
              {t('chat.scheduled.retry')}
            </button>
          )}
          <button
            type="button"
            className="botao botao-fantasma botao-p agendada-acao"
            onClick={() => cancel(a)}
          >
            {t('chat.scheduled.cancel')}
          </button>
        </li>
      ))}
    </ul>
  )
}
