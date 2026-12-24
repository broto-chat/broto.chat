import {
  MEETING_MODELS,
  type Meeting,
  type MeetingAction,
  type MeetingModel,
  type MeetingSnippet,
  type MeetingSummary,
} from '@broto/types'
import { type ReactNode, useRef, useState } from 'react'
import { api } from '../../cliente/api'
import { go } from '../../cliente/route'
import { useEstado } from '../../cliente/store'
import { useT } from '../../comum/i18n'
import { useFollowEnd, useScrollUntil, useTextHeight } from '../../ganchos/dom'
import { useLoad } from '../../ganchos/load'
import { useNotices } from '../../ganchos/notices'
import { useAfter } from '../../ganchos/time'
import { Button, baseHour, IconButton, Segmented } from '../../primitivas/base'
import { Icon } from '../../primitivas/Icon'
import { Menu, type MenuItem } from '../../primitivas/Menu'
import { Confirm } from '../../primitivas/Modal'
import { noticesNotify } from '../../primitivas/Notices'
import { clock } from '../../primitivas/recorder'
import { Failure, Skeleton } from '../../primitivas/States'
import {
  continuaReuniao,
  type GravacaoReuniao,
  sobraGuardado,
  terminaReuniao,
  useGravacaoReuniao,
} from './gravaReuniao'
import { AcaoNaLinha, CorrigirNome, MudarNotas, VersoesDasNotas } from './NotasExtras'
import { blocosDasNotas } from './notasDaIa'
import {
  abreAjustesDoSom,
  BarraPergunta,
  dia,
  dicaDoSomDaChamada,
  hostDo,
  minutos,
  noMac,
  nomeDe,
  Ondas,
  type Pessoa,
  Rostos,
  religa,
} from './Reunioes'

function PilulaGravando({
  g,
  transcricao,
  alternaTranscricao,
}: {
  g: GravacaoReuniao
  transcricao: boolean
  alternaTranscricao: () => void
}) {
  const { t } = useT()
  const semChamada = g.fontes.outros !== 'ouvindo'
  return (
    <div className="barra-inferior">
      {(semChamada || g.aviso) && (
        <p className={`pilula-dica ${g.aviso ? 'erro' : ''}`}>
          {g.aviso ?? dicaDoSomDaChamada(g.fontes.outros)}
          {!g.aviso && g.fontes.outros === 'parou' && (
            <button type="button" className="link-botao" onClick={() => void religa()}>
              {t('meetings.page.reconnect')}
            </button>
          )}
          {!g.aviso && g.fontes.outros === 'recusado' && noMac() && (
            <button type="button" className="link-botao" onClick={() => abreAjustesDoSom()}>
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
          <Ondas nivel={Math.max(g.niveis.eu, g.niveis.outros)} />
          <span className="pilula-tempo">{clock(g.decorrido)}</span>
        </button>
        {g.pendentes > 0 && <span className="pilula-pendentes">{t('meetings.page.transcribing')}</span>}
        <button
          type="button"
          className="pilula-terminar"
          disabled={g.terminando}
          onClick={() => void terminaReuniao()}
        >
          {g.terminando ? t('meetings.page.finishing') : t('meetings.page.finish')}
        </button>
      </div>
    </div>
  )
}

function PainelTranscricao({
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
  const lista = useRef<HTMLDivElement>(null)
  const total = trechos.length
  useScrollUntil(
    () => (foco ? lista.current?.querySelector(`[data-trecho="${CSS.escape(foco)}"]`) : null),
    [foco],
    {
      block: 'center',
    },
  )
  useFollowEnd(lista, total)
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
      <div className="falas" ref={lista}>
        {!total ? (
          <p className="falas-vazio">
            {aoVivo ? t('meetings.transcript.listening') : t('meetings.transcript.empty')}
          </p>
        ) : (
          trechos.map((tr, i) => {
            const antes = trechos[i - 1]
            const novo = !antes || antes.quem !== tr.quem || tr.inicioMs - antes.fimMs > 60_000
            return (
              <div
                key={tr.id}
                data-trecho={tr.id}
                className={`fala ${tr.quem} ${novo || foco === tr.id ? 'nova' : ''} ${foco === tr.id ? 'em-foco' : ''}`}
              >
                {(novo || foco === tr.id) && (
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

function Notas({ ws, r, gravando }: { ws: string; r: Meeting; gravando: boolean }) {
  const { t } = useT()
  const [texto, setTexto] = useState(r.notas)
  const salvo = useRef(r.notas)
  const ref = useRef<HTMLTextAreaElement>(null)
  useAfter(
    () => {
      if (texto === salvo.current) return
      salvo.current = texto
      api
        .mudaReuniao(ws, r.id, { notas: texto })
        .catch(() => noticesNotify(t('meetings.notes.saveFailed'), { erro: true }))
    },
    800,
    [texto, ws, r.id],
  )
  useTextHeight(ref, texto.split('\n').length)
  return (
    <textarea
      ref={ref}
      className="folha"
      value={texto}
      onChange={(e) => setTexto(e.target.value)}
      placeholder={gravando ? t('meetings.notes.placeholderLive') : t('meetings.notes.placeholder')}
      aria-label={t('meetings.notes.label')}
    />
  )
}

const comNegrito = (texto: string) => {
  const pedacos: ReactNode[] = []
  let de = 0
  for (const p of texto.split(/(\*\*[^*]+\*\*)/g)) {
    pedacos.push(
      p.startsWith('**') && p.endsWith('**') ? (
        <strong key={de}>{p.slice(2, -2)}</strong>
      ) : (
        p.replace(/[*_`]/g, '')
      ),
    )
    de += p.length
  }
  return pedacos
}

function NotasDaIa({
  r,
  trechos,
  nome,
  abreFonte,
  acao,
}: {
  r: Meeting
  trechos: MeetingSnippet[]
  nome: string
  abreFonte: (trecho: MeetingSnippet) => void
  acao: (texto: string, parte: 'caixa' | 'depois') => ReactNode
}) {
  const { t } = useT()
  const blocos = blocosDasNotas(r.resumo ?? '', r.notas, trechos)
  return (
    <article className="notas-ia">
      {blocos.map((b) =>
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
            <span>{comNegrito(b.texto)}</span>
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

export function PaginaReuniao({ id }: { id: string }) {
  const { t } = useT()
  const ws = useEstado((e) => e.ws) as string
  const nome = useEstado((e) => e.conta?.pessoa?.nome?.split(' ')[0]) ?? t('meetings.page.you')
  const conversas = useEstado((e) => e.painel?.conversas)
  const gravacao = useGravacaoReuniao()
  const [r, setR] = useState<Meeting | null>(null)
  const [trechos, setTrechos] = useState<MeetingSnippet[]>([])
  const [falhou, setFalhou] = useState(false)
  const [vista, setVista] = useState<'ia' | 'minhas'>('ia')
  const [editando, setEditando] = useState<string | null>(null)
  const [apagando, setApagando] = useState(false)
  const [titulo, setTitulo] = useState('')
  const [transcricao, setTranscricao] = useState(false)
  const [refazendo, setRefazendo] = useState(false)
  const [acoes, setAcoes] = useState<MeetingAction[]>([])
  const [resumos, setResumos] = useState<MeetingSummary[]>([])
  const [corrigindo, setCorrigindo] = useState(false)
  const [foco, setFoco] = useState<string | null>(null)

  useLoad(
    () =>
      api
        .reuniao(ws, id)
        .then((d) => {
          setR(d.reuniao)
          setTitulo(d.reuniao.titulo)
          setTrechos(d.trechos)
          setAcoes(d.acoes ?? [])
          setResumos(d.resumos ?? [])
        })
        .catch(() => setFalhou(true)),
    [ws, id],
  )
  useNotices((a) => {
    if (a.tipo === 'reuniao' && a.reuniao.id === id) {
      if (a.removida) return go(`/w/${ws}/reunioes`)
      setR(a.reuniao)
      if (a.reuniao.estado === 'ready')
        api.reuniao(ws, id).then(
          (d) => {
            setAcoes(d.acoes ?? [])
            setResumos(d.resumos ?? [])
          },
          () => {},
        )
      setTitulo((atual) =>
        document.activeElement?.classList.contains('reuniao-titulo') ? atual : a.reuniao.titulo,
      )
    }
    if (a.tipo === 'reuniao-transcricao' && a.reuniaoId === id) {
      setRefazendo(false)
      if (a.trechos) {
        setTrechos(a.trechos)
        noticesNotify(t('meetings.transcript.redone'))
      } else noticesNotify(a.motivo ?? t('meetings.transcript.kept'), { erro: true })
    }
    if (a.tipo === 'reuniao-trecho' && a.reuniaoId === id)
      setTrechos((ts) =>
        a.removido
          ? ts.filter((x) => x.id !== a.trecho.id)
          : ts.some((x) => x.id === a.trecho.id)
            ? ts
            : [...ts, a.trecho].sort((x, y) => x.inicioMs - y.inicioMs),
      )
  })

  if (falhou)
    return (
      <Failure
        titulo={t('meetings.page.notFound.title')}
        texto={t('meetings.page.notFound.text')}
        aoTentar={() => go(`/w/${ws}/reunioes`)}
      />
    )
  if (!r) return <Skeleton linhas={6} />

  const aqui = gravacao?.reuniaoId === r.id ? gravacao : null
  const gravando = r.estado === 'recording'
  const salvaTitulo = () => {
    const novo = titulo.trim()
    if (!novo || novo === r.titulo) return setTitulo(r.titulo)
    api
      .mudaReuniao(ws, r.id, { titulo: novo })
      .then(setR, () => noticesNotify(t('meetings.page.titleSaveFailed'), { erro: true }))
  }
  const refaz = (modelo?: MeetingModel) =>
    api.resumeReuniao(ws, r.id, modelo).then(setR, (e) => noticesNotify((e as Error).message, { erro: true }))
  const textoParaFora = `**${r.titulo}**\n\n${r.resumo ?? r.notas}`
  const destinos = [...(conversas ?? [])]
    .filter((c) => !c.arquivada)
    .sort((a, b) => (b.ultimaEm ?? 0) - (a.ultimaEm ?? 0))
    .slice(0, 10)
  const participantes = r.evento?.participantes ?? []
  const modelo = MEETING_MODELS.find((m) => m.id === r.modelo) ?? MEETING_MODELS[0]

  return (
    <div className={`pagina pagina-reuniao ${transcricao ? 'com-painel' : ''}`}>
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
                ...destinos.map((c, i): MenuItem => ({
                  rotulo: t('meetings.page.sendTo', { name: `${c.tipo === 'channel' ? '#' : ''}${c.nome}` }),
                  icone: c.tipo === 'channel' ? 'hash' : 'conversa',
                  separa: i === 0,
                  faz: () =>
                    void api.envia(ws, c.id, textoParaFora).then(
                      () =>
                        noticesNotify(
                          t('meetings.page.sentTo', { name: `${c.tipo === 'channel' ? '#' : ''}${c.nome}` }),
                        ),
                      (e) => noticesNotify((e as Error).message, { erro: true }),
                    ),
                })),
              ]}
            />
          )}
          {!aqui && (
            <Menu
              rotulo={t('meetings.page.more')}
              itens={[
                ...(r.estado !== 'recording'
                  ? [
                      {
                        rotulo: refazendo ? t('meetings.page.redoing') : t('meetings.page.redo'),
                        icone: 'reiniciar' as const,
                        faz: () => {
                          if (refazendo) return
                          setRefazendo(true)
                          api.retranscreveReuniao(ws, r.id).then(
                            () => noticesNotify(t('meetings.page.redoingWithAudio')),
                            (e) => {
                              setRefazendo(false)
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
                        faz: () => setCorrigindo(true),
                      },
                    ]
                  : []),
                {
                  rotulo: t('meetings.page.delete'),
                  icone: 'lixo',
                  perigo: true,
                  separa: r.estado !== 'recording',
                  faz: () => setApagando(true),
                },
              ]}
            />
          )}
        </nav>

        <input
          className="reuniao-titulo"
          value={titulo}
          onChange={(e) => setTitulo(e.target.value)}
          onBlur={salvaTitulo}
          onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          aria-label={t('meetings.page.titleLabel')}
          maxLength={200}
        />
        <div className="reuniao-meta">
          <span className="meta-chip">
            <Icon nome="calendario" tamanho={13} />
            {dia(r.inicio)}, {baseHour(r.inicio)}
            {r.fim ? ` · ${minutos(r.fim - r.inicio)}` : ''}
          </span>
          {participantes.length > 0 && (
            <span className="meta-chip">
              <Rostos pessoas={participantes} max={4} />
              {participantes.length === 1
                ? nomeDe(participantes[0] as Pessoa)
                : participantes.length === 2
                  ? t('meetings.page.pair', {
                      a: nomeDe(participantes[0] as Pessoa),
                      b: nomeDe(participantes[1] as Pessoa),
                    })
                  : t('meetings.page.andMore', {
                      name: nomeDe(participantes[0] as Pessoa),
                      n: participantes.length - 1,
                    })}
            </span>
          )}
          {r.evento?.link && (
            <a className="meta-chip" href={r.evento.link} target="_blank" rel="noopener noreferrer">
              <Icon nome="link" tamanho={13} />
              {hostDo(r.evento.link)}
            </a>
          )}
        </div>

        {gravando ? (
          <>
            {!aqui && (
              <div className="reuniao-parada">
                <span>{t('meetings.page.stalled')}</span>
                <Button
                  pequeno
                  icone="mic"
                  disabled={Boolean(gravacao)}
                  onClick={() =>
                    continuaReuniao(ws, r).catch((e) => noticesNotify((e as Error).message, { erro: true }))
                  }
                >
                  {t('meetings.page.resume')}
                </Button>
                <Button
                  pequeno
                  onClick={async () => {
                    if (await sobraGuardado(r.id)) return
                    api
                      .terminaReuniao(ws, r.id)
                      .then(setR, (e) => noticesNotify((e as Error).message, { erro: true }))
                  }}
                >
                  {t('meetings.page.finishAndWrite')}
                </Button>
              </div>
            )}
            <Notas ws={ws} r={r} gravando />
          </>
        ) : (
          <>
            <div className="vista-notas">
              <Segmented
                rotulo={t('meetings.page.whichNotes')}
                valor={vista}
                muda={setVista}
                opcoes={[
                  { valor: 'ia', texto: t('meetings.page.aiNotes') },
                  { valor: 'minhas', texto: t('meetings.page.myNotes') },
                ]}
              />
              <span className="espaco" />
              {vista === 'ia' && r.estado !== 'summarizing' && editando === null && (
                <>
                  <Menu
                    rotulo={t('meetings.page.template')}
                    gatilho={
                      <span className="modelo-gatilho">
                        {modelo?.nome} <Icon nome="baixo" tamanho={12} />
                      </span>
                    }
                    itens={MEETING_MODELS.map((m) => ({
                      rotulo: m.id === r.modelo ? `${m.nome} ✓` : m.nome,
                      faz: () => void refaz(m.id),
                    }))}
                  />
                  {r.resumo && (
                    <IconButton
                      icone="lapis"
                      rotulo={t('meetings.page.editAi')}
                      onClick={() => setEditando(r.resumo ?? '')}
                    />
                  )}
                  <IconButton
                    icone="reiniciar"
                    rotulo={t('meetings.page.rewrite')}
                    onClick={() => void refaz()}
                  />
                </>
              )}
            </div>
            {vista === 'minhas' ? (
              <Notas ws={ws} r={r} gravando={false} />
            ) : r.estado === 'summarizing' ? (
              <div className="escrevendo" role="status">
                <span className="girando pequeno" aria-hidden="true" />
                {t('meetings.page.writing')}
              </div>
            ) : editando !== null ? (
              <div className="editando-notas">
                <textarea
                  className="folha moldura"
                  value={editando}
                  onChange={(e) => setEditando(e.target.value)}
                  aria-label={t('meetings.page.aiNotes')}
                />
                <div className="linha">
                  <Button
                    tipo="principal"
                    pequeno
                    onClick={() =>
                      api.mudaReuniao(ws, r.id, { resumo: editando }).then((n) => {
                        setR(n)
                        setEditando(null)
                      })
                    }
                  >
                    {t('meetings.page.save')}
                  </Button>
                  <Button pequeno onClick={() => setEditando(null)}>
                    {t('meetings.page.cancel')}
                  </Button>
                </div>
              </div>
            ) : (
              <>
                {r.estado === 'failed' && (
                  <div className="reuniao-parada">
                    <span>{r.erro ?? t('meetings.page.aiFailed')}</span>
                    <Button pequeno onClick={() => void refaz()}>
                      {t('meetings.page.retry')}
                    </Button>
                  </div>
                )}
                {r.resumo && (
                  <NotasDaIa
                    r={r}
                    trechos={trechos}
                    nome={nome}
                    abreFonte={(trecho) => {
                      setTranscricao(true)
                      setFoco(trecho.id)
                    }}
                    acao={(texto, parte) => {
                      const a = acoes.find((x) => texto.includes(x.texto))
                      return a ? (
                        <AcaoNaLinha
                          ws={ws}
                          a={a}
                          parte={parte}
                          aoMudar={(n) => setAcoes((l) => l.map((x) => (x.id === n.id ? n : x)))}
                        />
                      ) : null
                    }}
                  />
                )}
                <VersoesDasNotas
                  resumos={resumos}
                  r={r}
                  aoUsar={(v) =>
                    api
                      .mudaReuniao(ws, r.id, { resumo: v.texto })
                      .then(setR, (e) => noticesNotify((e as Error).message, { erro: true }))
                  }
                />
                <MudarNotas
                  ws={ws}
                  r={r}
                  aoAplicar={(texto) =>
                    api.mudaReuniao(ws, r.id, { resumo: texto }).then(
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

        {aqui ? (
          <PilulaGravando
            g={aqui}
            transcricao={transcricao}
            alternaTranscricao={() => setTranscricao((v) => !v)}
          />
        ) : (
          !gravando && (
            <BarraPergunta
              ws={ws}
              reuniaoId={r.id}
              placeholder={t('meetings.page.ask.placeholder')}
              sugestoes={[t('meetings.page.ask.s1'), t('meetings.page.ask.s2'), t('meetings.page.ask.s3')]}
              antes={
                <button
                  type="button"
                  className={`pilula-som ${transcricao ? 'sel' : ''}`}
                  aria-pressed={transcricao}
                  aria-label={transcricao ? t('meetings.transcript.hide') : t('meetings.transcript.show')}
                  title={t('meetings.transcript.title')}
                  onClick={() => setTranscricao((v) => !v)}
                >
                  <Ondas nivel={0.5} />
                </button>
              }
            />
          )
        )}
      </div>
      {transcricao && (
        <PainelTranscricao
          trechos={trechos}
          nome={nome}
          aoVivo={gravando}
          foco={foco}
          fecha={() => {
            setTranscricao(false)
            setFoco(null)
          }}
        />
      )}
      {corrigindo && (
        <CorrigirNome
          ws={ws}
          r={r}
          fecha={() => setCorrigindo(false)}
          aoCorrigir={(d) => {
            setR(d.reuniao)
            setTrechos(d.trechos)
          }}
        />
      )}
      {apagando && (
        <Confirm
          titulo={t('meetings.page.deleteConfirm.title')}
          texto={t('meetings.page.deleteConfirm.text')}
          acao={t('meetings.page.deleteConfirm.action')}
          fecha={() => setApagando(false)}
          confirma={async () => {
            await api.apagaReuniao(ws, r.id)
            go(`/w/${ws}/reunioes`)
          }}
        />
      )}
    </div>
  )
}
