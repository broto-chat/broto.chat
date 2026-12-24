import { useState } from 'react'
import { api, type Scheduled } from '../../cliente/api'
import { currentLanguage, t, useT } from '../../comum/i18n'
import { useCarrega } from '../../ganchos/carga'
import { Icone } from '../../primitivas/Icone'

const quandoSai = (ts: number) => {
  const dia = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()
  const hora = new Intl.DateTimeFormat(currentLanguage(), { hour: '2-digit', minute: '2-digit' }).format(
    new Date(ts),
  )
  const dias = Math.round((dia(new Date(ts)) - dia(new Date())) / 86_400_000)
  if (dias === 0) return t('chat.scheduled.today', { hora })
  if (dias === 1) return t('chat.scheduled.tomorrow', { hora })
  return quandoSaiLongo(ts)
}

const quandoSaiLongo = (ts: number) =>
  new Intl.DateTimeFormat(currentLanguage(), {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ts))

export function AgendadasDaConversa({
  ws,
  conversaId,
  threadId,
}: {
  ws: string
  conversaId: string
  threadId: string | null
}) {
  const { t } = useT()
  const [lista, setLista] = useState<Scheduled[]>([])
  useCarrega(
    (vivo) =>
      api
        .agendadas(ws)
        .then((l) => {
          if (vivo()) setLista(l)
        })
        .catch(() => {}),
    [ws],
    { aviso: (a) => a.tipo === 'agendada' },
  )
  const daqui = lista.filter(
    (a) =>
      a.conversaId === conversaId &&
      a.threadId === threadId &&
      (a.estado === 'scheduled' || (a.estado === 'failed' && Date.now() - a.quando < 86_400_000)),
  )
  if (!daqui.length) return null
  return (
    <ul className="agendadas" aria-label={t('chat.scheduled.label')}>
      {daqui.map((a) => (
        <li key={a.id} className={`agendada ${a.estado}`}>
          <Icone nome={a.estado === 'failed' ? 'aviso' : 'relogio'} tamanho={13} />
          <span className="agendada-quando">
            {a.estado === 'failed'
              ? t('chat.scheduled.failed', { motivo: a.motivo ?? t('chat.scheduled.error') })
              : t('chat.scheduled.goesOut', { quando: quandoSai(a.quando) })}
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
            onClick={() => {
              api.cancelaAgendada(ws, a.id).catch(() => {})
            }}
          >
            {t('chat.scheduled.cancel')}
          </button>
        </li>
      ))}
    </ul>
  )
}
