import type { EventSchedule, Meeting, MeetingQuestion, SituationSchedule } from '@broto/types'
import { type ReactNode, useRef, useState } from 'react'
import { api } from '../../cliente/api'
import { go } from '../../cliente/route'
import { useEstado } from '../../cliente/store'
import { currentLanguage, type Key, t, useT } from '../../comum/i18n'
import { Texto } from '../../comum/TextBlock'
import { useAddressRollback } from '../../ganchos/address'
import { useScrollUntil } from '../../ganchos/dom'
import { useLoad } from '../../ganchos/load'
import { useNotices } from '../../ganchos/notices'
import { useUntil } from '../../ganchos/time'
import { Button, baseHour, Empty, IconButton, Label } from '../../primitivas/base'
import { Icon } from '../../primitivas/Icon'
import { noticesNotify } from '../../primitivas/Notices'
import { clock } from '../../primitivas/recorder'
import { Failure, Skeleton } from '../../primitivas/States'
import {
  comecaReuniao,
  noAppDoComputador,
  religaSomDaChamada,
  type SituacaoFonte,
  tituloDeAgora,
  useGravacaoReuniao,
} from './gravaReuniao'
import { AcoesAbertas, AntesDaReuniao } from './NotasExtras'
import { PaginaReuniao } from './PaginaReuniao'

export function Reunioes({ id }: { id?: string | undefined }) {
  return id ? <PaginaReuniao key={id} id={id} /> : <ListaReunioes />
}

export const dia = (ms: number) => {
  const d = new Date(ms).setHours(0, 0, 0, 0)
  const hoje = new Date().setHours(0, 0, 0, 0)
  if (d === hoje) return t('meetings.day.today')
  if (d === hoje - 86_400_000) return t('meetings.day.yesterday')
  if (d === hoje + 86_400_000) return t('meetings.day.tomorrow')
  return new Date(ms).toLocaleDateString(currentLanguage(), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  })
}

export const minutos = (ms: number) => {
  const m = Math.max(1, Math.round(ms / 60_000))
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`
}

const previa = (r: Meeting) =>
  (r.resumo ?? r.notas)
    .split('\n')
    .map((l) =>
      l
        .replace(/^[#>\-*\s[\]x]+/, '')
        .replace(/[*_`]/g, '')
        .trim(),
    )
    .find((l) => l.length > 3) ?? ''

export type Pessoa = { nome: string | null; email: string }

export const nomeDe = (p: Pessoa) => p.nome ?? p.email.split('@')[0] ?? p.email

const iniciais = (p: Pessoa) =>
  nomeDe(p)
    .split(/[\s._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((x) => x[0]?.toUpperCase())
    .join('')

export function Rostos({ pessoas, max = 3 }: { pessoas: Pessoa[]; max?: number }) {
  if (!pessoas.length) return null
  return (
    <span className="rostos" title={pessoas.map(nomeDe).join(', ')}>
      {pessoas.slice(0, max).map((p) => (
        <span key={p.email} className="rosto" title={nomeDe(p)}>
          {iniciais(p)}
        </span>
      ))}
      {pessoas.length > max && <span className="rosto mais">+{pessoas.length - max}</span>}
    </span>
  )
}

const BARRAS = [
  ['a', 0.55],
  ['b', 1],
  ['c', 0.75],
  ['d', 0.4],
] as const

export function Ondas({ nivel }: { nivel: number }) {
  return (
    <span className="ondas" aria-hidden="true">
      {BARRAS.map(([chave, f]) => (
        <span key={chave} style={{ transform: `scaleY(${Math.max(0.18, Math.min(1, nivel * f * 1.4))})` }} />
      ))}
    </span>
  )
}

function useGravar(ws: string) {
  const [abrindo, setAbrindo] = useState(false)
  const grava = async (evento?: EventSchedule) => {
    setAbrindo(true)
    try {
      const r = await comecaReuniao(ws, evento?.titulo ?? tituloDeAgora(), evento?.id)
      go(`/w/${ws}/reunioes/${r.id}`)
    } catch (e) {
      noticesNotify((e as Error).message, { erro: true })
    } finally {
      setAbrindo(false)
    }
  }
  return { abrindo, grava }
}

const entraEGrava = (e: EventSchedule, grava: (e: EventSchedule) => Promise<void>) => {
  void grava(e)
  if (e.link) window.open(e.link, '_blank', 'noopener')
}

export const hostDo = (link: string) => {
  try {
    return new URL(link).hostname.replace(/^www\./, '')
  } catch {
    return link
  }
}

export function BarraPergunta({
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
  const [conversa, setConversa] = useState<(MeetingQuestion & { chave: number })[]>([])
  const contador = useRef(0)
  const [esperando, setEsperando] = useState<string | null>(null)
  const [texto, setTexto] = useState('')
  const fim = useRef<HTMLDivElement>(null)
  const total = conversa.length
  useScrollUntil(() => (total || esperando ? fim.current : null), [total, esperando], {
    block: 'nearest',
    behavior: 'smooth',
  })
  const pergunta = async (q: string) => {
    const p = q.trim()
    if (!p || esperando) return
    setTexto('')
    setEsperando(p)
    try {
      const r = await api.perguntaReuniao(
        ws,
        reuniaoId,
        p,
        conversa.map(({ pergunta, resposta }) => ({ pergunta, resposta })),
      )
      contador.current++
      setConversa((c) => [...c, { ...r, chave: contador.current }])
    } catch (e) {
      noticesNotify((e as Error).message, { erro: true })
      setTexto(p)
    } finally {
      setEsperando(null)
    }
  }
  return (
    <>
      {(total > 0 || esperando) && (
        <section className="perguntas" aria-label={t('meetings.questions.label')}>
          {conversa.map((c) => (
            <div key={c.chave} className="pergunta">
              <p className="pergunta-q">{c.pergunta}</p>
              <div className="pergunta-r">
                <Texto texto={c.resposta} />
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
          {esperando && (
            <div className="pergunta">
              <p className="pergunta-q">{esperando}</p>
              <p className="pergunta-r pensando" role="status">
                <span className="girando pequeno" aria-hidden="true" /> {t('meetings.questions.reading')}
              </p>
            </div>
          )}
          <div ref={fim} />
        </section>
      )}
      <div className="barra-inferior">
        {!total && !esperando && (
          <div className="sugestoes-pergunta">
            {sugestoes.map((s) => (
              <button key={s} type="button" onClick={() => void pergunta(s)}>
                {s}
              </button>
            ))}
          </div>
        )}
        <form
          className="barra-pergunta"
          onSubmit={(e) => {
            e.preventDefault()
            void pergunta(texto)
          }}
        >
          {antes}
          <input
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder={placeholder}
            aria-label={placeholder}
            disabled={Boolean(esperando)}
          />
          <button
            type="submit"
            className="campo-enviar"
            aria-label={t('meetings.questions.ask')}
            disabled={!texto.trim() || Boolean(esperando)}
          >
            <Icon nome="enviar" tamanho={15} />
          </button>
        </form>
      </div>
    </>
  )
}

function ListaReunioes() {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const gravacao = useGravacaoReuniao()
  const [lista, setLista] = useState<Meeting[] | null>(null)
  const [falhou, setFalhou] = useState(false)
  const { abrindo, grava } = useGravar(ws)

  useLoad(
    () =>
      api
        .reunioes(ws)
        .then((l) => {
          setLista(l)
          setFalhou(false)
        })
        .catch(() => setFalhou(true)),
    [ws],
    { aviso: (a) => a.tipo === 'reuniao' },
  )

  const grupos: [string, Meeting[]][] = []
  for (const r of lista ?? []) {
    const d = dia(r.inicio)
    const g = grupos.find(([x]) => x === d)
    if (g) g[1].push(r)
    else grupos.push([d, [r]])
  }

  return (
    <div className="pagina pagina-reunioes">
      <div className="pagina-coluna media reunioes">
        <header className="pagina-topo">
          <div>
            <h1>{t('meetings.title')}</h1>
          </div>
          <div className="topo-secao-acoes">
            {gravacao ? (
              <Button
                tipo="principal"
                icone="mic"
                onClick={() => go(`/w/${ws}/reunioes/${gravacao.reuniaoId}`)}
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
        <Agenda ws={ws} gravando={Boolean(gravacao)} grava={grava} />
        <AcoesAbertas ws={ws} />
        {falhou && !lista ? (
          <Failure aoTentar={() => location.reload()} />
        ) : !lista ? (
          <Skeleton linhas={4} />
        ) : !lista.length ? (
          <Empty
            titulo={t('meetings.empty.title')}
            texto={noAppDoComputador() ? t('meetings.empty.app') : t('meetings.empty.browser')}
          />
        ) : (
          grupos.map(([d, rs]) => (
            <section key={d} className="reunioes-grupo">
              <h2>{d}</h2>
              <ul>
                {rs.map((r) => (
                  <li key={r.id}>
                    <button
                      type="button"
                      className="reuniao-item"
                      onClick={() => go(`/w/${ws}/reunioes/${r.id}`)}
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
                        {previa(r) && <span className="reuniao-item-previa">{previa(r)}</span>}
                      </span>
                      <Rostos pessoas={r.evento?.participantes ?? []} />
                      <span className="reuniao-item-meta">
                        {baseHour(r.inicio)}
                        {r.fim ? ` · ${minutos(r.fim - r.inicio)}` : ''}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
        {!!lista?.length && (
          <BarraPergunta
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

function Agenda({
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
  const [ligando, setLigando] = useState(false)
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
    if (busca.get('agenda') === 'erro')
      noticesNotify(busca.get('motivo') ?? t('meetings.agenda.failed'), { erro: true })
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
          disabled={ligando}
          onClick={async () => {
            setLigando(true)
            try {
              location.href = (await api.ligaAgenda(ws)).url
            } catch (e) {
              noticesNotify((e as Error).message, { erro: true })
              setLigando(false)
            }
          }}
        >
          {t('meetings.agenda.connect')}
        </Button>
      </div>
    )
  const agora = Date.now()
  const proximas = a.eventos.filter((e) => !e.diaInteiro && !e.recusado && e.fim > agora).slice(0, 4)
  return (
    <section className="agenda">
      <h2>{t('meetings.agenda.next')}</h2>
      {a.erro ? (
        <p className="agenda-vazia">{a.erro}</p>
      ) : !proximas.length ? (
        <p className="agenda-vazia">{t('meetings.agenda.empty')}</p>
      ) : (
        <ul>
          {proximas.map((e) => {
            const agoraMesmo = e.inicio - 5 * 60_000 <= agora
            return (
              <li key={e.id} className={`agenda-evento ${agoraMesmo ? 'agora' : ''}`}>
                <span className="agenda-data">
                  <span>
                    {dia(e.inicio) === t('meetings.day.today') ? dia(e.inicio) : dia(e.inicio).slice(0, 3)}
                  </span>
                  <strong>{baseHour(e.inicio)}</strong>
                </span>
                <span className="agenda-titulo">
                  <strong>{e.titulo}</strong>
                  <span>
                    {agoraMesmo && e.inicio > agora
                      ? t('meetings.agenda.startsIn', {
                          n: Math.max(1, Math.round((e.inicio - agora) / 60_000)),
                        })
                      : agoraMesmo
                        ? t('meetings.agenda.now')
                        : minutos(e.fim - e.inicio)}
                    {e.link ? ` · ${hostDo(e.link)}` : ''}
                  </span>
                  {!e.reuniaoId && e.participantes.length > 1 && <AntesDaReuniao ws={ws} eventoId={e.id} />}
                </span>
                <Rostos pessoas={e.participantes} />
                {e.reuniaoId ? (
                  <Button pequeno onClick={() => go(`/w/${ws}/reunioes/${e.reuniaoId}`)}>
                    {t('meetings.agenda.openNotes')}
                  </Button>
                ) : (
                  !gravando && (
                    <Button
                      pequeno
                      tipo={agoraMesmo ? 'principal' : 'secundario'}
                      icone="mic"
                      onClick={() => (e.link ? entraEGrava(e, grava) : void grava(e))}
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

const FONTE: Record<SituacaoFonte, Key> = {
  ouvindo: 'meetings.source.listening',
  religando: 'meetings.source.reconnecting',
  'sem-som': 'meetings.source.silent',
  recusado: 'meetings.source.denied',
  parou: 'meetings.source.stopped',
  desligado: 'meetings.source.unavailable',
}

const ponte = () =>
  (
    window as {
      brotoApp?: { plataforma?: string; computador?: { abreAjustesDoSistema?: (id: string) => unknown } }
    }
  ).brotoApp

export const noMac = () => noAppDoComputador() && ponte()?.plataforma === 'darwin'

export const abreAjustesDoSom = () => void ponte()?.computador?.abreAjustesDoSistema?.('audio')

export const religa = async () => {
  if (!(await religaSomDaChamada())) noticesNotify(t('meetings.source.reconnectFailed'), { erro: true })
}

export function dicaDoSomDaChamada(s: SituacaoFonte): string {
  if (s === 'parou') return t('meetings.source.tip.stopped')
  if (s === 'religando') return t('meetings.source.tip.reconnecting')
  const prefix = t('meetings.source.tip.prefix', { state: t(FONTE[s]) })
  if (noMac()) return t('meetings.source.tip.mac', { prefix })
  if (noAppDoComputador()) return t('meetings.source.tip.desktop', { prefix })
  return t('meetings.source.tip.browser', { prefix })
}

export function LembreteReuniao({ rota }: { rota: string }) {
  const { t } = useT()
  const g = useGravacaoReuniao()
  if (!g || rota === `/reunioes/${g.reuniaoId}`) return null
  return (
    <button
      type="button"
      className="lembrete-reuniao"
      onClick={() => go(`/w/${g.ws}/reunioes/${g.reuniaoId}`)}
      aria-label={t('meetings.reminder.aria', { time: clock(g.decorrido) })}
    >
      <Ondas nivel={Math.max(g.niveis.eu, g.niveis.outros)} />
      {clock(g.decorrido)}
    </button>
  )
}

export function AvisoReuniaoComecando() {
  const { t, plural } = useT()
  const ws = useEstado((e) => e.ws)
  const gravacao = useGravacaoReuniao()
  const [evento, setEvento] = useState<EventSchedule | null>(null)
  const { abrindo, grava } = useGravar(ws ?? '')
  useNotices((a) => {
    if (a.tipo === 'reuniao-comecando') setEvento(a.evento)
  })
  useUntil(() => setEvento(null), evento ? evento.inicio + 10 * 60_000 : null)
  if (!evento || !ws || gravacao) return null
  const fecha = () => setEvento(null)
  return (
    <div className="aviso-reuniao" role="alert">
      <span className="aviso-reuniao-icone" aria-hidden="true">
        <Icon nome="calendario" tamanho={16} />
      </span>
      <span className="aviso-reuniao-texto">
        <strong>{evento.titulo}</strong>
        <span>
          {evento.inicio > Date.now()
            ? t('meetings.starting.startsAt', { time: baseHour(evento.inicio) })
            : t('meetings.starting.started')}
          {evento.participantes.length > 1
            ? ` · ${plural('meetings.starting.people', evento.participantes.length)}`
            : ''}
        </span>
      </span>
      <span className="espaco" />
      {evento.link && (
        <Button
          pequeno
          tipo="principal"
          icone="mic"
          disabled={abrindo}
          onClick={() => {
            fecha()
            entraEGrava(evento, grava)
          }}
        >
          {t('meetings.joinRecord')}
        </Button>
      )}
      <Button
        pequeno
        tipo={evento.link ? 'secundario' : 'principal'}
        icone={evento.link ? undefined : 'mic'}
        disabled={abrindo}
        onClick={() => {
          fecha()
          void grava(evento)
        }}
      >
        {evento.link ? t('meetings.starting.recordOnly') : t('meetings.record')}
      </Button>
      <IconButton icone="x" rotulo={t('meetings.starting.dismiss')} onClick={fecha} />
    </div>
  )
}
