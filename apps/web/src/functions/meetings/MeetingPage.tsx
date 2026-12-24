import {
  MEETING_MODELS,
  type Meeting,
  type MeetingAction,
  type MeetingModel,
  type MeetingSnippet,
  type MeetingSummary,
} from '@broto/types'
import { type ReactNode, useRef, useState } from 'react'
import { api } from '../../client/api'
import { go } from '../../client/route'
import { useEstado } from '../../client/store'
import { useT } from '../../common/i18n'
import { useFollowEnd, useScrollUntil, useTextHeight } from '../../hooks/dom'
import { useLoad } from '../../hooks/load'
import { useNotices } from '../../hooks/notices'
import { useAfter } from '../../hooks/teamPackage'
import { Button, baseHour, IconButton, Segmented } from '../../primitives/base'
import { Icon } from '../../primitives/Icon'
import { Menu } from '../../primitives/Menu'
import { Confirm } from '../../primitives/Modal'
import { noticesNotify } from '../../primitives/Notices'
import { clock } from '../../primitives/recorder'
import { Failure, Skeleton } from '../../primitives/States'
import { noteBlocks } from './aiNotes'
import { ChangeNotes, FixName, LineAction, NoteVersions } from './ExtraNotes'
import {
  callSoundHint,
  day,
  Faces,
  inMac,
  meetingsHostOf,
  meetingsReconnect,
  minutes,
  nameOf,
  openSoundSettings,
  type Person,
  QuestionBar,
  Waves,
} from './Meetings'
import {
  continueMeeting,
  finishMeeting,
  type MeetingRecording,
  savedLeftover,
  useMeetingRecording,
} from './recordMeeting'

function RecordingPill({
  g,
  transcricao,
  alternaTranscricao,
}: {
  g: MeetingRecording
  transcricao: boolean
  alternaTranscricao: () => void
}) {
  const { t } = useT()
  const withoutCall = g.fontes.outros !== 'ouvindo'
  return (
    <div className="barra-inferior">
      {(withoutCall || g.aviso) && (
        <p className={`pilula-dica ${g.aviso ? 'erro' : ''}`}>
          {g.aviso ?? callSoundHint(g.fontes.outros)}
          {!g.aviso && g.fontes.outros === 'parou' && (
            <button type="button" className="link-botao" onClick={() => void meetingsReconnect()}>
              {t('meetings.page.reconnect')}
            </button>
          )}
          {!g.aviso && g.fontes.outros === 'recusado' && inMac() && (
            <button type="button" className="link-botao" onClick={() => openSoundSettings()}>
              {t('meetings.page.openSettings')}
            </button>
          )}
        </p>
      )}
      <div className="pilula-gravando">
        <button
          type="button"
          className={`pilula-som ${transcricao ? 'sel' : ''}`}
          aria-pressed={transcricao}
          aria-label={transcricao ? t('meetings.transcript.hide') : t('meetings.transcript.showLive')}
          title={t('meetings.transcript.live')}
          onClick={alternaTranscricao}
        >
          <Waves nivel={Math.max(g.niveis.eu, g.niveis.outros)} />
          <span className="pilula-tempo">{clock(g.decorrido)}</span>
        </button>
        {g.pendentes > 0 && <span className="pilula-pendentes">{t('meetings.page.transcribing')}</span>}
        <button
          type="button"
          className="pilula-terminar"
          disabled={g.terminando}
          onClick={() => void finishMeeting()}
        >
          {g.terminando ? t('meetings.page.finishing') : t('meetings.page.finish')}
        </button>
      </div>
    </div>
  )
}

function TranscriptPanel({
  trechos,
  nome,
  aoVivo,
  foco,
  fecha,
}: {
  trechos: MeetingSnippet[]
  nome: string
  aoVivo: boolean
  foco?: string | null
  fecha: () => void
}) {
  const { t } = useT()
  const list = useRef<HTMLDivElement>(null)
  const total = trechos.length
  useScrollUntil(
    () => (foco ? list.current?.querySelector(`[data-trecho="${CSS.escape(foco)}"]`) : null),
    [foco],
    {
      block: 'center',
    },
  )
  useFollowEnd(list, total)
  return (
    <aside className="painel-transcricao" aria-label={t('meetings.transcript.title')}>
      <header>
        <strong>{t('meetings.transcript.title')}</strong>
        {aoVivo && (
          <span className="ao-vivo">
            <span className="ponto-gravando" aria-hidden="true" /> {t('meetings.transcript.liveBadge')}
          </span>
        )}
        <span className="espaco" />
        <IconButton icone="x" rotulo={t('meetings.transcript.close')} onClick={fecha} />
      </header>
      <div className="falas" ref={list}>
        {!total ? (
          <p className="falas-vazio">
            {aoVivo ? t('meetings.transcript.listening') : t('meetings.transcript.empty')}
          </p>
        ) : (
          trechos.map((tr, i) => {
            const before = trechos[i - 1]
            const fresh = !before || before.quem !== tr.quem || tr.inicioMs - before.fimMs > 60_000
            return (
              <div
                key={tr.id}
                data-trecho={tr.id}
                className={`fala ${tr.quem} ${fresh || foco === tr.id ? 'nova' : ''} ${foco === tr.id ? 'em-foco' : ''}`}
              >
                {(fresh || foco === tr.id) && (
                  <span className="fala-quem">
                    {tr.quem === 'eu' ? nome : t('meetings.transcript.others')} · {clock(tr.inicioMs)}
                  </span>
                )}
                <p>{tr.texto}</p>
              </div>
            )
          })
        )}
      </div>
    </aside>
  )
}

function Notes({ ws, r, gravando }: { ws: string; r: Meeting; gravando: boolean }) {
  const { t } = useT()
  const [text, setText] = useState(r.notas)
  const saved = useRef(r.notas)
  const ref = useRef<HTMLTextAreaElement>(null)
  useAfter(
    () => {
      if (text === saved.current) return
      saved.current = text
      api
        .mudaReuniao(ws, r.id, { notas: text })
        .catch(() => noticesNotify(t('meetings.notes.saveFailed'), { erro: true }))
    },
    800,
    [text, ws, r.id],
  )
  useTextHeight(ref, text.split('\n').length)
  return (
    <textarea
      ref={ref}
      className="folha"
      value={text}
      onChange={(e) => setText(e.target.value)}
      placeholder={gravando ? t('meetings.notes.placeholderLive') : t('meetings.notes.placeholder')}
      aria-label={t('meetings.notes.label')}
    />
  )
}

const withNegrito = (text: string) => {
  const pieces: ReactNode[] = []
  let from = 0
  for (const p of text.split(/(\*\*[^*]+\*\*)/g)) {
    pieces.push(
      p.startsWith('**') && p.endsWith('**') ? (
        <strong key={from}>{p.slice(2, -2)}</strong>
      ) : (
        p.replace(/[*_`]/g, '')
      ),
    )
    from += p.length
  }
  return pieces
}

function AiNotes({
  r,
  trechos,
  nome,
  abreFonte,
  acao,
}: {
  r: Meeting
  trechos: MeetingSnippet[]
  nome: string
  abreFonte: (snippet: MeetingSnippet) => void
  acao: (text: string, part: 'caixa' | 'depois') => ReactNode
}) {
  const { t } = useT()
  const blocks = noteBlocks(r.resumo ?? '', r.notas, trechos)
  return (
    <article className="notas-ia">
      {blocks.map((b) =>
        b.tipo === 'titulo' ? (
          <h3 key={b.linha}>{b.texto}</h3>
        ) : (
          <div
            key={b.linha}
            className={`linha-nota ${b.tipo} ${b.origem}`}
            style={{ paddingLeft: b.tipo === 'item' ? 18 + b.nivel * 18 : 0 }}
          >
            {b.tipo === 'item' &&
              ((b.tarefa !== null && acao(b.texto, 'caixa')) || (
                <span className="marcador" aria-hidden="true">
                  {b.tarefa === null ? (b.nivel ? '–' : '•') : b.tarefa ? '☑' : '☐'}
                </span>
              ))}
            <span>{withNegrito(b.texto)}</span>
            {b.fonte && (
              <button
                type="button"
                className={`ver-fonte ${b.citada ? 'citada' : ''}`}
                aria-label={t('meetings.transcript.seeSource', { time: clock(b.fonte.inicioMs) })}
                onClick={() => b.fonte && abreFonte(b.fonte)}
              >
                {b.citada ? clock(b.fonte.inicioMs) : <Icon nome="conversa" tamanho={12} />}
              </button>
            )}
            {b.fonte && (
              <span className="fonte-da-linha" role="tooltip">
                <span className="fala-quem">
                  {b.fonte.quem === 'eu' ? nome : t('meetings.transcript.others')} · {clock(b.fonte.inicioMs)}
                </span>
                “{b.fonte.texto}”
              </span>
            )}
            {b.tipo === 'item' && b.tarefa !== null && acao(b.texto, 'depois')}
          </div>
        ),
      )}
    </article>
  )
}

export function MeetingPage({ id }: { id: string }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const nome = useEstado((e) => e.conta?.pessoa?.nome?.split(' ')[0]) ?? t('meetings.page.you')
  const conversations = useEstado((e) => e.painel?.conversas)
  const gravacao = useMeetingRecording()
  const [r, setR] = useState<Meeting | null>(null)
  const [snippets, setSnippets] = useState<MeetingSnippet[]>([])
  const [failed, setFailed] = useState(false)
  const [seen, setSeen] = useState<'ia' | 'minhas'>('ia')
  const [editing, setEditing] = useState<string | null>(null)
  const [deleting, setDeleting] = useState(false)
  const [title, setTitle] = useState('')
  const [transcript, setTranscript] = useState(false)
  const [redoing, setRedoing] = useState(false)
  const [actions, setActions] = useState<MeetingAction[]>([])
  const [summaries, setSummaries] = useState<MeetingSummary[]>([])
  const [fixing, setFixing] = useState(false)
  const [focus, setFocus] = useState<string | null>(null)

  useLoad(
    () =>
      api
        .reuniao(ws, id)
        .then((d) => {
          setR(d.reuniao)
          setTitle(d.reuniao.titulo)
          setSnippets(d.trechos)
          setActions(d.acoes ?? [])
          setSummaries(d.resumos ?? [])
        })
        .catch(() => setFailed(true)),
    [ws, id],
  )
  useNotices((a) => {
    if (a.tipo === 'reuniao' && a.reuniao.id === id) {
      if (a.removida) return go(`/w/${ws}/reunioes`)
      setR(a.reuniao)
      if (a.reuniao.estado === 'ready')
        api.reuniao(ws, id).then(
          (d) => {
            setActions(d.acoes ?? [])
            setSummaries(d.resumos ?? [])
          },
          () => {},
        )
      setTitle((current) =>
        document.activeElement?.classList.contains('reuniao-titulo') ? current : a.reuniao.titulo,
      )
    }
    if (a.tipo === 'reuniao-transcricao' && a.reuniaoId === id) {
      setRedoing(false)
      if (a.trechos) {
        setSnippets(a.trechos)
        noticesNotify(t('meetings.transcript.redone'))
      } else noticesNotify(a.motivo ?? t('meetings.transcript.kept'), { erro: true })
    }
    if (a.tipo === 'reuniao-trecho' && a.reuniaoId === id)
      setSnippets((ts) =>
        a.removido
          ? ts.filter((x) => x.id !== a.trecho.id)
          : ts.some((x) => x.id === a.trecho.id)
            ? ts
            : [...ts, a.trecho].sort((x, y) => x.inicioMs - y.inicioMs),
      )
  })

  if (failed)
    return (
      <Failure
        titulo={t('meetings.page.notFound.title')}
        texto={t('meetings.page.notFound.text')}
        aoTentar={() => go(`/w/${ws}/reunioes`)}
      />
    )
  if (!r) return <Skeleton linhas={6} />

  const here = gravacao?.reuniaoId === r.id ? gravacao : null
  const gravando = r.estado === 'recording'
  const saveTitle = () => {
    const fresh = title.trim()
    if (!fresh || fresh === r.titulo) return setTitle(r.titulo)
    api
      .mudaReuniao(ws, r.id, { titulo: fresh })
      .then(setR, () => noticesNotify(t('meetings.page.titleSaveFailed'), { erro: true }))
  }
  const redo = (model?: MeetingModel) =>
    api.resumeReuniao(ws, r.id, model).then(setR, (e) => noticesNotify((e as Error).message, { erro: true }))
  const textForOutside = `**${r.titulo}**\n\n${r.resumo ?? r.notas}`
  const destinations = [...(conversations ?? [])]
    .filter((c) => !c.arquivada)
    .sort((a, b) => (b.ultimaEm ?? 0) - (a.ultimaEm ?? 0))
    .slice(0, 10)
  const participants = r.evento?.participantes ?? []
  const model = MEETING_MODELS.find((m) => m.id === r.modelo) ?? MEETING_MODELS[0]

  return (
    <div className={`pagina pagina-reuniao ${transcript ? 'com-painel' : ''}`}>
      <div className="folha-coluna">
        <nav className="folha-topo">
          <button type="button" className="link-botao" onClick={() => go(`/w/${ws}/reunioes`)}>
            ‹ {t('meetings.title')}
          </button>
          <span className="espaco" />
          {!gravando && (r.resumo || r.notas) && (
            <Menu
              rotulo={t('meetings.page.send')}
              icone="enviar"
              itens={[
                {
                  rotulo: t('meetings.page.copyNotes'),
                  icone: 'copiar',
                  faz: () =>
                    void navigator.clipboard.writeText(`# ${r.titulo}\n\n${r.resumo ?? r.notas}`).then(
                      () => noticesNotify(t('meetings.page.notesCopied')),
                      () => noticesNotify(t('meetings.copyFailed'), { erro: true }),
                    ),
                },
                ...destinations.map(
                  (c, i): MenuItem => ({
                    rotulo: t('meetings.page.sendTo', {
                      name: `${c.tipo === 'channel' ? '#' : ''}${c.nome}`,
                    }),
                    icone: c.tipo === 'channel' ? 'hash' : 'conversa',
                    separa: i === 0,
                    faz: () =>
                      void api.envia(ws, c.id, textForOutside).then(
                        () =>
                          noticesNotify(
                            t('meetings.page.sentTo', {
                              name: `${c.tipo === 'channel' ? '#' : ''}${c.nome}`,
                            }),
                          ),
                        (e) => noticesNotify((e as Error).message, { erro: true }),
                      ),
                  }),
                ),
              ]}
            />
          )}
          {!here && (
            <Menu
              rotulo={t('meetings.page.more')}
              itens={[
                ...(r.estado !== 'recording'
                  ? [
                      {
                        rotulo: redoing ? t('meetings.page.redoing') : t('meetings.page.redo'),
                        icone: 'reiniciar' as const,
                        faz: () => {
                          if (redoing) return
                          setRedoing(true)
                          api.retranscreveReuniao(ws, r.id).then(
                            () => noticesNotify(t('meetings.page.redoingWithAudio')),
                            (e) => {
                              setRedoing(false)
                              noticesNotify((e as Error).message, { erro: true })
                            },
                          )
                        },
                      },
                    ]
                  : []),
                ...(r.estado !== 'recording'
                  ? [
                      {
                        rotulo: t('meetings.page.fixName'),
                        icone: 'lapis' as const,
                        faz: () => setFixing(true),
                      },
                    ]
                  : []),
                {
                  rotulo: t('meetings.page.delete'),
                  icone: 'lixo',
                  perigo: true,
                  separa: r.estado !== 'recording',
                  faz: () => setDeleting(true),
                },
              ]}
            />
          )}
        </nav>

        <input
          className="reuniao-titulo"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={saveTitle}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          aria-label={t('meetings.page.titleLabel')}
          maxLength={200}
        />
        <div className="reuniao-meta">
          <span className="meta-chip">
            <Icon nome="calendario" tamanho={13} />
            {day(r.inicio)}, {baseHour(r.inicio)}
            {r.fim ? ` · ${minutes(r.fim - r.inicio)}` : ''}
          </span>
          {participants.length > 0 && (
            <span className="meta-chip">
              <Faces pessoas={participants} max={4} />
              {participants.length === 1
                ? nameOf(participants[0] as Person)
                : participants.length === 2
                  ? t('meetings.page.pair', {
                      a: nameOf(participants[0] as Person),
                      b: nameOf(participants[1] as Person),
                    })
                  : t('meetings.page.andMore', {
                      name: nameOf(participants[0] as Person),
                      n: participants.length - 1,
                    })}
            </span>
          )}
          {r.evento?.link && (
            <a className="meta-chip" href={r.evento.link} target="_blank" rel="noopener noreferrer">
              <Icon nome="link" tamanho={13} />
              {meetingsHostOf(r.evento.link)}
            </a>
          )}
        </div>

        {gravando ? (
          <>
            {!here && (
              <div className="reuniao-parada">
                <span>{t('meetings.page.stalled')}</span>
                <Button
                  pequeno
                  icone="mic"
                  disabled={Boolean(gravacao)}
                  onClick={() =>
                    continueMeeting(ws, r).catch((e) => noticesNotify((e as Error).message, { erro: true }))
                  }
                >
                  {t('meetings.page.resume')}
                </Button>
                <Button
                  pequeno
                  onClick={async () => {
                    if (await savedLeftover(r.id)) return
                    api
                      .terminaReuniao(ws, r.id)
                      .then(setR, (e) => noticesNotify((e as Error).message, { erro: true }))
                  }}
                >
                  {t('meetings.page.finishAndWrite')}
                </Button>
              </div>
            )}
            <Notes ws={ws} r={r} gravando />
          </>
        ) : (
          <>
            <div className="vista-notas">
              <Segmented
                rotulo={t('meetings.page.whichNotes')}
                valor={seen}
                muda={setSeen}
                opcoes={[
                  { valor: 'ia', texto: t('meetings.page.aiNotes') },
                  { valor: 'minhas', texto: t('meetings.page.myNotes') },
                ]}
              />
              <span className="espaco" />
              {seen === 'ia' && r.estado !== 'summarizing' && editing === null && (
                <>
                  <Menu
                    rotulo={t('meetings.page.template')}
                    gatilho={
                      <span className="modelo-gatilho">
                        {model?.nome} <Icon nome="baixo" tamanho={12} />
                      </span>
                    }
                    itens={MEETING_MODELS.map((m) => ({
                      rotulo: m.id === r.modelo ? `${m.nome} ✓` : m.nome,
                      faz: () => void redo(m.id),
                    }))}
                  />
                  {r.resumo && (
                    <IconButton
                      icone="lapis"
                      rotulo={t('meetings.page.editAi')}
                      onClick={() => setEditing(r.resumo ?? '')}
                    />
                  )}
                  <IconButton
                    icone="reiniciar"
                    rotulo={t('meetings.page.rewrite')}
                    onClick={() => void redo()}
                  />
                </>
              )}
            </div>
            {seen === 'minhas' ? (
              <Notes ws={ws} r={r} gravando={false} />
            ) : r.estado === 'summarizing' ? (
              <div className="escrevendo" role="status">
                <span className="girando pequeno" aria-hidden="true" />
                {t('meetings.page.writing')}
              </div>
            ) : editing !== null ? (
              <div className="editando-notas">
                <textarea
                  className="folha moldura"
                  value={editing}
                  onChange={(e) => setEditing(e.target.value)}
                  aria-label={t('meetings.page.aiNotes')}
                />
                <div className="linha">
                  <Button
                    tipo="principal"
                    pequeno
                    onClick={() =>
                      api.mudaReuniao(ws, r.id, { resumo: editing }).then((n) => {
                        setR(n)
                        setEditing(null)
                      })
                    }
                  >
                    {t('meetings.page.save')}
                  </Button>
                  <Button pequeno onClick={() => setEditing(null)}>
                    {t('meetings.page.cancel')}
                  </Button>
                </div>
              </div>
            ) : (
              <>
                {r.estado === 'failed' && (
                  <div className="reuniao-parada">
                    <span>{r.erro ?? t('meetings.page.aiFailed')}</span>
                    <Button pequeno onClick={() => void redo()}>
                      {t('meetings.page.retry')}
                    </Button>
                  </div>
                )}
                {r.resumo && (
                  <AiNotes
                    r={r}
                    trechos={snippets}
                    nome={nome}
                    abreFonte={(snippet) => {
                      setTranscript(true)
                      setFocus(snippet.id)
                    }}
                    acao={(text, part) => {
                      const a = actions.find((x) => text.includes(x.texto))
                      return a ? (
                        <LineAction
                          ws={ws}
                          a={a}
                          parte={part}
                          aoMudar={(n) => setActions((l) => l.map((x) => (x.id === n.id ? n : x)))}
                        />
                      ) : null
                    }}
                  />
                )}
                <NoteVersions
                  resumos={summaries}
                  r={r}
                  aoUsar={(v) =>
                    api
                      .mudaReuniao(ws, r.id, { resumo: v.texto })
                      .then(setR, (e) => noticesNotify((e as Error).message, { erro: true }))
                  }
                />
                <ChangeNotes
                  ws={ws}
                  r={r}
                  aoAplicar={(text) =>
                    api.mudaReuniao(ws, r.id, { resumo: text }).then(
                      (n) => {
                        setR(n)
                        noticesNotify(t('meetings.page.updated'))
                      },
                      (e) => noticesNotify((e as Error).message, { erro: true }),
                    )
                  }
                />
              </>
            )}
          </>
        )}

        {here ? (
          <RecordingPill
            g={here}
            transcricao={transcript}
            alternaTranscricao={() => setTranscript((v) => !v)}
          />
        ) : (
          !gravando && (
            <QuestionBar
              ws={ws}
              reuniaoId={r.id}
              placeholder={t('meetings.page.ask.placeholder')}
              sugestoes={[t('meetings.page.ask.s1'), t('meetings.page.ask.s2'), t('meetings.page.ask.s3')]}
              antes={
                <button
                  type="button"
                  className={`pilula-som ${transcript ? 'sel' : ''}`}
                  aria-pressed={transcript}
                  aria-label={transcript ? t('meetings.transcript.hide') : t('meetings.transcript.show')}
                  title={t('meetings.transcript.title')}
                  onClick={() => setTranscript((v) => !v)}
                >
                  <Waves nivel={0.5} />
                </button>
              }
            />
          )
        )}
      </div>
      {transcript && (
        <TranscriptPanel
          trechos={snippets}
          nome={nome}
          aoVivo={gravando}
          foco={focus}
          fecha={() => {
            setTranscript(false)
            setFocus(null)
          }}
        />
      )}
      {fixing && (
        <FixName
          ws={ws}
          r={r}
          fecha={() => setFixing(false)}
          aoCorrigir={(d) => {
            setR(d.reuniao)
            setSnippets(d.trechos)
          }}
        />
      )}
      {deleting && (
        <Confirm
          titulo={t('meetings.page.deleteConfirm.title')}
          texto={t('meetings.page.deleteConfirm.text')}
          acao={t('meetings.page.deleteConfirm.action')}
          fecha={() => setDeleting(false)}
          confirma={async () => {
            await api.apagaReuniao(ws, r.id)
            go(`/w/${ws}/reunioes`)
          }}
        />
      )}
    </div>
  )
}
