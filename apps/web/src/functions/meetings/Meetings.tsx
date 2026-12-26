import type { EventSchedule, Meeting, MeetingQuestion, SituationSchedule } from '@broto/types'
import { type ReactNode, useRef, useState } from 'react'
import { api } from '../../client/api'
import { go } from '../../client/route'
import { useAppState } from '../../client/store'
import { currentLanguage, type Key, t, useT } from '../../common/i18n'
import { forgetServerReason } from '../../common/serverReason'
import { TextBlock } from '../../common/TextBlock'
import { useAddressRollback } from '../../hooks/address'
import { useScrollUntil } from '../../hooks/dom'
import { useLoad } from '../../hooks/load'
import { useNotices } from '../../hooks/notices'
import { useUntil } from '../../hooks/teamPackage'
import { Button, baseHour, IconButton, Label } from '../../primitives/base'
import { Icon } from '../../primitives/Icon'
import { noticesNotify } from '../../primitives/Notices'
import { clock } from '../../primitives/recorder'
import { Failure, Skeleton } from '../../primitives/States'
import { agendaFailure } from './agendaFailure'
import { MeetingBefore, OpenActions } from './ExtraNotes'
import { MeetingPage } from './MeetingPage'
import { NoMeetings } from './NoMeetings'
import {
  cancelMicrophoneWait,
  checkVoice,
  dismissStalled,
  inComputerApp,
  notifyRecordFailure,
  nowTitle,
  reconnectCallSound,
  retryStalled,
  type SourceSituation,
  startMeeting,
  useMeetingRecording,
  useStalledRecording,
  useWaitingForMicrophone,
} from './recordMeeting'

export function Meetings({ id }: { id?: string | undefined }) {
  return id ? <MeetingPage key={id} id={id} /> : <MeetingList />
}

export const day = (ms: number) => {
  const d = new Date(ms).setHours(0, 0, 0, 0)
  const today = new Date().setHours(0, 0, 0, 0)
  if (d === today) return t('meetings.day.today')
  if (d === today - 86_400_000) return t('meetings.day.yesterday')
  if (d === today + 86_400_000) return t('meetings.day.tomorrow')
  return new Date(ms).toLocaleDateString(currentLanguage(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
}

export const minutes = (ms: number) => {
  const m = Math.max(1, Math.round(ms / 60_000))
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`
}

const preview = (r: Meeting) =>
  (r.resumo ?? r.notas)
    .split('\n')
    .map((l) =>
      l
        .replace(/^[#>\-*\s[\]x]+/, '')
        .replace(/[*_`]/g, '')
        .trim(),
    )
    .find((l) => l.length > 3) ?? ''

export type Person = { nome: string | null; email: string }

export const nameOf = (p: Person) => p.nome ?? p.email.split('@')[0] ?? p.email

const initial = (p: Person) =>
  nameOf(p)
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((x) => x[0]?.toUpperCase())
    .join('')

export function Faces({ pessoas, max = 3 }: { pessoas: Person[]; max?: number }) {
  if (!pessoas.length) return null
  return (
    <span className="rostos" title={pessoas.map(nameOf).join(', ')}>
      {pessoas.slice(0, max).map((p) => (
        <span key={p.email} className="rosto" title={nameOf(p)}>
          {initial(p)}
        </span>
      ))}
      {pessoas.length > max && <span className="rosto mais">+{pessoas.length - max}</span>}
    </span>
  )
}

const BARS = [
  ['a', 0.55],
  ['b', 1],
  ['c', 0.75],
  ['d', 0.4],
] as const

export function Waves({ nivel }: { nivel: number }) {
  return (
    <span className="ondas" aria-hidden="true">
      {BARS.map(([key, f]) => (
        <span key={key} style={{ transform: `scaleY(${Math.max(0.18, Math.min(1, nivel * f * 1.4))})` }} />
      ))}
    </span>
  )
}

function useRecord(ws: string) {
  const [opening, setOpening] = useState(false)
  const record = async (event?: EventSchedule) => {
    setOpening(true)
    try {
      const r = await startMeeting(ws, event?.titulo ?? nowTitle(), event?.id)
      go(`/w/${ws}/meetings/${r.id}`)
    } catch (e) {
      notifyRecordFailure(e)
    } finally {
      setOpening(false)
    }
  }
  return { abrindo: opening, grava: record }
}

const enterAndRecord = (e: EventSchedule, record: (e: EventSchedule) => Promise<void>) => {
  void record(e)
  if (e.link) window.open(e.link, '_blank', 'noopener')
}

export const meetingsHostOf = (link: string) => {
  try {
    return new URL(link).hostname.replace(/^www\./, '')
  } catch {
    return link
  }
}

export function QuestionBar({
  ws,
  reuniaoId,
  sugestoes,
  placeholder,
  antes,
}: {
  ws: string
  reuniaoId: string | null
  sugestoes: string[]
  placeholder: string
  antes?: ReactNode
}) {
  const { t } = useT()
  const [conversation, setConversation] = useState<(MeetingQuestion & { chave: number })[]>([])
  const counter = useRef(0)
  const [waiting, setWaiting] = useState<string | null>(null)
  const [text, setText] = useState('')
  const end = useRef<HTMLDivElement>(null)
  const total = conversation.length
  useScrollUntil(() => (total || waiting ? end.current : null), [total, waiting], {
    block: 'nearest',
    behavior: 'smooth',
  })
  const question = async (q: string) => {
    const p = q.trim()
    if (!p || waiting) return
    setText('')
    setWaiting(p)
    try {
      const r = await api.perguntaReuniao(
        ws,
        reuniaoId,
        p,
        conversation.map(({ pergunta, resposta }) => ({ pergunta, resposta })),
      )
      counter.current++
      setConversation((c) => [...c, { ...r, chave: counter.current }])
    } catch (e) {
      noticesNotify((e as Error).message, { erro: true })
      setText(p)
    } finally {
      setWaiting(null)
    }
  }
  return (
    <>
      {(total > 0 || waiting) && (
        <section className="perguntas" aria-label={t('meetings.questions.label')}>
          {conversation.map((c) => (
            <div key={c.chave} className="pergunta">
              <p className="pergunta-q">{c.pergunta}</p>
              <div className="pergunta-r">
                <TextBlock texto={c.resposta} />
                <IconButton
                  icone="copiar"
                  rotulo={t('meetings.questions.copy')}
                  onClick={() =>
                    navigator.clipboard.writeText(c.resposta).then(
                      () => noticesNotify(t('meetings.copied')),
                      () => noticesNotify(t('meetings.copyFailed'), { erro: true }),
                    )
                  }
                />
              </div>
            </div>
          ))}
          {waiting && (
            <div className="pergunta">
              <p className="pergunta-q">{waiting}</p>
              <p className="pergunta-r pensando" role="status">
                <span className="girando pequeno" aria-hidden="true" /> {t('meetings.questions.reading')}
              </p>
            </div>
          )}
          <div ref={end} />
        </section>
      )}
      <div className="barra-inferior">
        {!total && !waiting && (
          <div className="sugestoes-pergunta">
            {sugestoes.map((s) => (
              <button key={s} type="button" onClick={() => void question(s)}>
                {s}
              </button>
            ))}
          </div>
        )}
        <form
          className="barra-pergunta"
          onSubmit={(e) => {
            e.preventDefault()
            void question(text)
          }}
        >
          {antes}
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={placeholder}
            aria-label={placeholder}
            disabled={Boolean(waiting)}
          />
          <button
            type="submit"
            className="campo-enviar"
            aria-label={t('meetings.questions.ask')}
            disabled={!text.trim() || Boolean(waiting)}
          >
            <Icon nome="enviar" tamanho={15} />
          </button>
        </form>
      </div>
    </>
  )
}

function MeetingList() {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const recording = useMeetingRecording()
  const [list, setList] = useState<Meeting[] | null>(null)
  const [failed, setFailed] = useState(false)
  const { abrindo, grava } = useRecord(ws)
  const canChangeVoice = useAppState((e) => e.painel?.permissoes.includes('chaves.ia')) ?? false
  const [missingEngine, setMissingEngine] = useState<string | null | undefined>(undefined)

  useLoad(() => checkVoice(ws).then((v) => setMissingEngine(v.motivo)), [ws], {
    aviso: (a) => a.tipo === 'workspace',
  })

  useLoad(
    () =>
      api
        .reunioes(ws)
        .then((l) => {
          setList(l)
          setFailed(false)
        })
        .catch(() => setFailed(true)),
    [ws],
    { aviso: (a) => a.tipo === 'reuniao' },
  )

  const groups: [string, Meeting[]][] = []
  for (const r of list ?? []) {
    const d = day(r.inicio)
    const g = groups.find(([x]) => x === d)
    if (g) g[1].push(r)
    else groups.push([d, [r]])
  }

  return (
    <div className="pagina pagina-reunioes">
      <div className="pagina-coluna media reunioes">
        <header className="pagina-topo">
          <div>
            <h1>{t('meetings.title')}</h1>
          </div>
          <div className="topo-secao-acoes">
            {recording ? (
              <Button
                tipo="principal"
                icone="mic"
                onClick={() => go(`/w/${ws}/meetings/${recording.reuniaoId}`)}
              >
                {t('meetings.back')}
              </Button>
            ) : (
              <Button tipo="principal" icone="mic" disabled={abrindo} onClick={() => grava()}>
                {abrindo ? t('meetings.opening') : t('meetings.recordNow')}
              </Button>
            )}
          </div>
        </header>
        <Schedule ws={ws} gravando={Boolean(recording)} grava={grava} />
        <OpenActions ws={ws} />
        {failed && !list ? (
          <Failure aoTentar={() => location.reload()} />
        ) : !list || (!list.length && missingEngine === undefined) ? (
          <Skeleton linhas={4} />
        ) : !list.length ? (
          <NoMeetings
            missingEngine={missingEngine ?? null}
            canChange={canChangeVoice}
            inApp={inComputerApp()}
            onOpenVoice={() => go(`/w/${ws}/settings/ai/voice`)}
          />
        ) : (
          groups.map(([d, rs]) => (
            <section key={d} className="reunioes-grupo">
              <h2>{d}</h2>
              <ul>
                {rs.map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      className="reuniao-item"
                      onClick={() => go(`/w/${ws}/meetings/${r.id}`)}
                    >
                      <span className="reuniao-item-icone" aria-hidden="true">
                        <Icon nome={r.estado === 'recording' ? 'mic' : 'arquivo'} tamanho={15} />
                      </span>
                      <span className="reuniao-item-texto">
                        <span className="reuniao-item-topo">
                          <strong>{r.titulo}</strong>
                          {r.estado === 'recording' && (
                            <Label papel="ao-vivo">{t('meetings.state.recording')}</Label>
                          )}
                          {r.estado === 'summarizing' && (
                            <Label papel="ia">{t('meetings.state.writing')}</Label>
                          )}
                          {r.estado === 'failed' && <Label papel="erro">{t('meetings.state.failed')}</Label>}
                        </span>
                        {preview(r) && <span className="reuniao-item-previa">{preview(r)}</span>}
                      </span>
                      <Faces pessoas={r.evento?.participantes ?? []} />
                      <span className="reuniao-item-meta">
                        {baseHour(r.inicio)}
                        {r.fim ? ` · ${minutes(r.fim - r.inicio)}` : ''}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
        {!!list?.length && (
          <QuestionBar
            ws={ws}
            reuniaoId={null}
            placeholder={t('meetings.ask.placeholder')}
            sugestoes={[t('meetings.ask.s1'), t('meetings.ask.s2'), t('meetings.ask.s3')]}
          />
        )}
      </div>
    </div>
  )
}

function Schedule({
  ws,
  gravando,
  grava,
}: {
  ws: string
  gravando: boolean
  grava: (e?: EventSchedule) => Promise<void>
}) {
  const { t } = useT()
  const [a, setA] = useState<SituationSchedule | null>(null)
  const [turningOn, setTurningOn] = useState(false)
  useLoad(
    () =>
      api
        .agenda(ws)
        .then(setA)
        .catch(() => {}),
    [ws],
    { aCada: 60_000 },
  )
  useAddressRollback(({ busca }) => {
    if (busca.get('agenda') === 'ligada') noticesNotify(t('meetings.agenda.connected'))
    const failure = agendaFailure(busca, document.cookie)
    if (failure !== null) {
      noticesNotify(failure || t('meetings.agenda.failed'), { erro: true })
      document.cookie = forgetServerReason
    }
    return busca.has('agenda')
  })
  if (!a?.disponivel) return null
  if (!a.conectada)
    return (
      <div className="agenda-ligar">
        <span className="agenda-ligar-icone" aria-hidden="true">
          <Icon nome="calendario" tamanho={18} />
        </span>
        <div>
          <strong>{t('meetings.agenda.followTitle')}</strong>
          <p>{t('meetings.agenda.followText')}</p>
        </div>
        <Button
          disabled={turningOn}
          onClick={async () => {
            setTurningOn(true)
            try {
              location.href = (await api.ligaAgenda(ws)).url
            } catch (e) {
              noticesNotify((e as Error).message, { erro: true })
              setTurningOn(false)
            }
          }}
        >
          {t('meetings.agenda.connect')}
        </Button>
      </div>
    )
  const now = Date.now()
  const next = a.eventos.filter((e) => !e.diaInteiro && !e.recusado && e.fim > now).slice(0, 4)
  return (
    <section className="agenda">
      <h2>{t('meetings.agenda.next')}</h2>
      {a.erro ? (
        <p className="agenda-vazia">{a.erro}</p>
      ) : !next.length ? (
        <p className="agenda-vazia">{t('meetings.agenda.empty')}</p>
      ) : (
        <ul>
          {next.map((e) => {
            const rightNow = e.inicio - 5 * 60_000 <= now
            return (
              <li key={e.id} className={`agenda-evento ${rightNow ? 'agora' : ''}`}>
                <span className="agenda-data">
                  <span>
                    {day(e.inicio) === t('meetings.day.today') ? day(e.inicio) : day(e.inicio).slice(0, 3)}
                  </span>
                  <strong>{baseHour(e.inicio)}</strong>
                </span>
                <span className="agenda-titulo">
                  <strong>{e.titulo}</strong>
                  <span>
                    {rightNow && e.inicio > now
                      ? t('meetings.agenda.startsIn', {
                          n: Math.max(1, Math.round((e.inicio - now) / 60_000)),
                        })
                      : rightNow
                        ? t('meetings.agenda.now')
                        : minutes(e.fim - e.inicio)}
                    {e.link ? ` · ${meetingsHostOf(e.link)}` : ''}
                  </span>
                  {!e.reuniaoId && e.participantes.length > 1 && <MeetingBefore ws={ws} eventoId={e.id} />}
                </span>
                <Faces pessoas={e.participantes} />
                {e.reuniaoId ? (
                  <Button pequeno onClick={() => go(`/w/${ws}/meetings/${e.reuniaoId}`)}>
                    {t('meetings.agenda.openNotes')}
                  </Button>
                ) : (
                  !gravando && (
                    <Button
                      pequeno
                      tipo={rightNow ? 'principal' : 'secundario'}
                      icone="mic"
                      onClick={() => (e.link ? enterAndRecord(e, grava) : void grava(e))}
                    >
                      {e.link ? t('meetings.joinRecord') : t('meetings.record')}
                    </Button>
                  )
                )}
              </li>
            )
          })}
        </ul>
      )}
      <p className="agenda-conta">
        {a.email || t('meetings.agenda.defaultName')} ·{' '}
        <button
          type="button"
          className="link-botao"
          onClick={() =>
            api.desligaAgenda(ws).then(
              () => setA({ ...a, conectada: false, email: null, eventos: [] }),
              () => noticesNotify(t('meetings.agenda.disconnectFailed'), { erro: true }),
            )
          }
        >
          {t('meetings.agenda.disconnect')}
        </button>
      </p>
    </section>
  )
}

const SOURCE: Record<SourceSituation, Key> = {
  ouvindo: 'meetings.source.listening',
  religando: 'meetings.source.reconnecting',
  'sem-som': 'meetings.source.silent',
  recusado: 'meetings.source.denied',
  parou: 'meetings.source.stopped',
  desligado: 'meetings.source.unavailable',
}

const bridge = () =>
  (
    window as {
      brotoApp?: { plataforma?: string; computador?: { abreAjustesDoSistema?: (id: string) => unknown } }
    }
  ).brotoApp

export const inMac = () => inComputerApp() && bridge()?.plataforma === 'darwin'

export const openSoundSettings = () => void bridge()?.computador?.abreAjustesDoSistema?.('audio')

export const meetingsReconnect = async () => {
  if (!(await reconnectCallSound())) noticesNotify(t('meetings.source.reconnectFailed'), { erro: true })
}

export function callSoundHint(s: SourceSituation): string {
  if (s === 'parou') return t('meetings.source.tip.stopped')
  if (s === 'religando') return t('meetings.source.tip.reconnecting')
  const prefix = t('meetings.source.tip.prefix', { state: t(SOURCE[s]) })
  if (inMac()) return t('meetings.source.tip.mac', { prefix })
  if (inComputerApp()) return t('meetings.source.tip.desktop', { prefix })
  return t('meetings.source.tip.browser', { prefix })
}

export function MeetingReminder({ rota }: { rota: string }) {
  const { t } = useT()
  const g = useMeetingRecording()
  if (!g || rota === `/meetings/${g.reuniaoId}`) return null
  return (
    <button
      type="button"
      className="lembrete-reuniao"
      onClick={() => go(`/w/${g.ws}/meetings/${g.reuniaoId}`)}
      aria-label={t('meetings.reminder.aria', { time: clock(g.decorrido) })}
    >
      <Waves nivel={Math.max(g.niveis.eu, g.niveis.outros)} />
      {clock(g.decorrido)}
    </button>
  )
}

export function StalledRecordingNotice() {
  const { t } = useT()
  const stalled = useStalledRecording()
  const [retrying, setRetrying] = useState(false)
  const waiting = useWaitingForMicrophone()
  if (!stalled && !retrying && !waiting) return null
  const retry = async () => {
    if (!stalled) return
    setRetrying(true)
    try {
      const r = await retryStalled(stalled)
      go(`/w/${stalled.ws}/meetings/${r.id}`)
    } catch (e) {
      notifyRecordFailure(e)
    } finally {
      setRetrying(false)
    }
  }
  if (waiting)
    return (
      <div className="aviso-reuniao" role="alert">
        <span className="aviso-reuniao-icone" aria-hidden="true">
          <Icon nome="mic" tamanho={16} />
        </span>
        <span className="aviso-reuniao-texto">
          <strong>{t('meetings.microphoneWait.title')}</strong>
          <span>{t('meetings.microphoneWait.text')}</span>
        </span>
        <span className="espaco" />
        <Button pequeno tipo="secundario" onClick={cancelMicrophoneWait}>
          {t('meetings.microphoneWait.cancel')}
        </Button>
      </div>
    )
  return (
    <div className="aviso-reuniao" role="alert">
      <span className="aviso-reuniao-icone" aria-hidden="true">
        <Icon nome="aviso" tamanho={16} />
      </span>
      <span className="aviso-reuniao-texto">
        <strong>{t('meetings.stalled.title')}</strong>
        <span>{t('meetings.record.slow')}</span>
      </span>
      <span className="espaco" />
      <Button pequeno tipo="principal" disabled={retrying} onClick={() => void retry()}>
        {retrying ? t('meetings.opening') : t('meetings.stalled.retry')}
      </Button>
      <IconButton icone="x" rotulo={t('meetings.starting.dismiss')} onClick={dismissStalled} />
    </div>
  )
}

export function StartingMeetingNotice() {
  const { t, plural } = useT()
  const ws = useAppState((e) => e.ws)
  const recording = useMeetingRecording()
  const [event, setEvent] = useState<EventSchedule | null>(null)
  const { abrindo, grava } = useRecord(ws ?? '')
  useNotices((a) => {
    if (a.tipo === 'reuniao-comecando') setEvent(a.evento)
  })
  useUntil(() => setEvent(null), event ? event.inicio + 10 * 60_000 : null)
  if (!event || !ws || recording) return null
  const close = () => setEvent(null)
  return (
    <div className="aviso-reuniao" role="alert">
      <span className="aviso-reuniao-icone" aria-hidden="true">
        <Icon nome="calendario" tamanho={16} />
      </span>
      <span className="aviso-reuniao-texto">
        <strong>{event.titulo}</strong>
        <span>
          {event.inicio > Date.now()
            ? t('meetings.starting.startsAt', { time: baseHour(event.inicio) })
            : t('meetings.starting.started')}
          {event.participantes.length > 1
            ? ` · ${plural('meetings.starting.people', event.participantes.length)}`
            : ''}
        </span>
      </span>
      <span className="espaco" />
      {event.link && (
        <Button
          pequeno
          tipo="principal"
          icone="mic"
          disabled={abrindo}
          onClick={() => {
            close()
            enterAndRecord(event, grava)
          }}
        >
          {t('meetings.joinRecord')}
        </Button>
      )}
      <Button
        pequeno
        tipo={event.link ? 'secundario' : 'principal'}
        icone={event.link ? undefined : 'mic'}
        disabled={abrindo}
        onClick={() => {
          close()
          void grava(event)
        }}
      >
        {event.link ? t('meetings.starting.recordOnly') : t('meetings.record')}
      </Button>
      <IconButton icone="x" rotulo={t('meetings.starting.dismiss')} onClick={close} />
    </div>
  )
}
