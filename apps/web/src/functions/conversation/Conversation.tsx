import { agentColor } from '@broto/tokens'
import {
  type Approval,
  type Conversation as Conv,
  canInChannel,
  canSpeak,
  type Message as Msg,
  type Participant,
} from '@broto/types'
import { ruleRequest } from '@broto/types/contract'
import { type CSSProperties, useMemo, useRef, useState } from 'react'
import { ApiError, api } from '../../client/api'
import { drafts } from '../../client/deviceDraft'
import { go } from '../../client/route'
import { change, current, listenNotices, useEstado } from '../../client/store'
import { AgentScreen, useMachineWithScreen } from '../../common/AgentScreen'
import { backgroundOf, useBackgrounds } from '../../common/conversationBackground'
import { useT } from '../../common/i18n'
import { ModelAgent } from '../../common/Model'
import { OtherPlaceQuestions } from '../../common/OtherPlaceQuestions'
import { paused, willStart } from '../../common/paused'
import { authorName } from '../../common/pieces'
import { TeamChips } from '../../common/TeamByModel'
import { manage, myContext } from '../../common/team'
import { useConversationScroll, useOnOpenConversation } from '../../hooks/conversation'
import { useOnResize, useScrollUntil } from '../../hooks/dom'
import { useEvent } from '../../hooks/event'
import { useLoad } from '../../hooks/load'
import { useNotices } from '../../hooks/notices'
import { useAfter, useClock } from '../../hooks/teamPackage'
import { Broto, react } from '../../primitives/Broto'
import { CardWithPointer } from '../../primitives/CardWithPointer'
import { Icon } from '../../primitives/Icon'
import { AgentPanel, ChannelPanel } from './AgentPanel'
import { AvatarAuthor, ChatBubble, NeedsFromYou, needsSeparator, Separator } from './Chat'
import { ConversationScheduled } from './ConversationScheduled'
import { DownloadConversation } from './DownloadConversation'
import { DraftField, type FieldHandle } from './DraftField'
import { linkMessage, messageLink, withoutMessage } from './linkMessage'
import { NewLine } from './NewLine'
import {
  arrivalsSummary,
  buttonLabel,
  decideScroll,
  firstNew,
  keepAtEnd,
  marked,
  my,
  placeAnnouncement,
} from './place'
import { ResumoDeVolta } from './RollbackSummary'
import { redoableReply } from './redoable'
import { ScopeRow } from './ScopeRow'
import { hasAppAccess } from './scopeChips'
import { ConversationVoice } from './voice/ConversationVoice'
import { WaitingResponses } from './WaitingResponses'

const routeMemory = import.meta.env.VITE_ROTA === 'memoria'

const merge = (m: Msg, ant: Msg | undefined) =>
  Boolean(
    ant &&
      ant.autorId === m.autorId &&
      ant.autorTipo === m.autorTipo &&
      m.criadoEm - ant.criadoEm < 120_000 &&
      !m.partes.some((p) => p.tipo === 'steps'),
  )

const nameOf = (m: Msg) => {
  const p = current().painel
  return p ? authorName(m, p.agentes, p.membros, p.integracoes) : ''
}
const personName = () => current().conta?.pessoa?.nome ?? ''

import { ConversationMenu } from './ConversationMenu'
import { EmptyConversation } from './EmptyConversation'
import { PausedBand } from './PausedBand'
import { TopState } from './TopState'

export function Conversation({
  id,
  thread,
  painel: openPanel,
  alternaPainel,
}: {
  id: string
  thread: string | null
  painel: boolean
  alternaPainel: () => void
}) {
  const { t, plural } = useT()
  const ws = useEstado((e) => e.ws) as string
  const panel = useEstado((e) => e.painel)
  const mainId = panel?.workspace.ajustes.principalId
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const runs = useEstado((e) => e.execucoes)
  const [conversation, setConversation] = useState<Conv | null>(null)
  const [participants, setParticipants] = useState<Participant[]>([])
  const [messages, setMessages] = useState<Msg[] | null>(null)
  const [approvals, setApprovals] = useState<Approval[]>([])
  const [typing, setTyping] = useState(false)
  const [seeScreen, setSeeScreen] = useState(false)
  const [fullScreen, setFullScreen] = useState(false)
  const [error, setError] = useState('')
  const [search, setSearch] = useState<string | null>(null)
  const [finding, setFinding] = useState(0)
  const scroll = useRef<HTMLElement>(null)
  const field = useRef<FieldHandle>(null)
  const [enabled, setEnabled] = useState<string | null>(null)
  const [openIn] = useState(() => Date.now())
  useAfter(() => setEnabled(null), enabled ? 2600 : null, [enabled])
  const pasted = useRef(true)
  const [newSince, setNewSince] = useState<string | null>(null)
  const [arrived, setArrived] = useState<Msg[]>([])
  const [longe, setLonge] = useState(false)
  const [readingResponse, setReadingResponse] = useState(false)
  const [announced, setAnnounced] = useState('')
  const noticeClock = useClock()
  const notify = (text: string) => {
    setAnnounced('')
    noticeClock.agenda(() => setAnnounced(text), 50)
  }
  const opened = useRef(false)
  const startOpen = useRef<string | null>(null)
  const queue = useRef<{
    n: number
    quem: string | null
    ultimo: number
    timer: ReturnType<typeof setTimeout> | null
  }>({ n: 0, quem: null, ultimo: 0, timer: null })

  useOnOpenConversation(ws, id, () => {
    change(() => ({ aberta: id }))
    let alive = true
    const euNow = current().conta?.pessoa?.id ?? ''
    const unread = current().painel?.conversas.find((c) => c.id === id)?.naoLidas ?? 0
    opened.current = false
    startOpen.current = null
    pasted.current = true
    setNewSince(null)
    setArrived([])
    setReadingResponse(false)
    const f = queue.current
    const anunciadas = new Set<string>()
    const announce = (m: Msg) => {
      f.n++
      if (!f.quem && marked(m, personName())) f.quem = nameOf(m)
      if (f.timer) return
      f.timer = setTimeout(
        () => {
          setAnnounced(placeAnnouncement(f.n, f.quem))
          f.n = 0
          f.quem = null
          f.ultimo = Date.now()
          f.timer = null
        },
        Math.max(500, 5000 - (Date.now() - f.ultimo)),
      )
    }
    Promise.all([api.conversa(ws, id), api.mensagens(ws, id), api.aprovacoes(ws)])
      .then(([c, ms, apps]) => {
        if (!alive) return
        setConversation(c.conversa)
        setParticipants(c.participantes)
        setMessages(ms)
        setNewSince(firstNew(ms, unread, euNow))
        setApprovals(apps)
      })
      .catch((e) => {
        const withoutAccess = e instanceof ApiError && (e.status === 403 || e.status === 404)
        if (withoutAccess) drafts.apagaDaConversa(ws, id)
        setError(e.message)
      })
    api.lida(ws, id).catch(() => {})
    change((e) =>
      e.painel
        ? {
            painel: {
              ...e.painel,
              conversas: e.painel.conversas.map((c) => (c.id === id ? { ...c, naoLidas: 0 } : c)),
            },
          }
        : {},
    )
    const target = listenNotices((a) => {
      if (a.tipo === 'mensagem' && a.conversaId === id) {
        if (a.mensagem.threadId) {
          setMessages(
            (ms) =>
              ms?.map((m) =>
                m.id === a.mensagem.threadId ? { ...m, respostas: (m.respostas ?? 0) + 1 } : m,
              ) ?? ms,
          )
        } else {
          setMessages((ms) => (ms && !ms.some((m) => m.id === a.mensagem.id) ? [...ms, a.mensagem] : ms))
          const m = a.mensagem
          if (!my(m, euNow) && !anunciadas.has(m.id)) {
            anunciadas.add(m.id)
            announce(m)
            if (!pasted.current) {
              setArrived((l) => (l.some((x) => x.id === m.id) ? l : [...l, m]))
              setNewSince((d) => d ?? m.id)
            }
          }
          api.lida(ws, id).catch(() => {})
        }
      }
      if (a.tipo === 'mensagem-alterada' && a.conversaId === id)
        setMessages(
          (ms) =>
            ms?.map((m) => (m.id === a.mensagem.id ? { ...a.mensagem, respostas: m.respostas } : m)) ?? ms,
        )
      if (a.tipo === 'aprovacao')
        setApprovals((l) => [a.aprovacao, ...l.filter((x) => x.id !== a.aprovacao.id)])
      if (a.tipo === 'conversa' && a.conversa.id === id) {
        setConversation((c) => (c ? { ...c, ...a.conversa } : c))
        api
          .conversa(ws, id)
          .then((c) => setParticipants(c.participantes))
          .catch(() => {})
      }
    })
    return () => {
      alive = false
      target()
      if (f.timer) clearTimeout(f.timer)
      f.timer = null
      f.n = 0
      f.quem = null
      change(() => ({ aberta: null }))
    }
  })

  const active = Object.values(runs).filter(
    (e) => e.conversaId === id && !e.threadId && ['queued', 'running', 'waiting'].includes(e.estado),
  )
  const pending = [
    ...approvals.filter((a) => a.estado === 'pending' && a.conversaId === id),
    ...(conversation?.tipo === 'direct' && conversation.agenteId
      ? (panel?.aprovacoes ?? []).filter(
          (a) => a.estado === 'pending' && a.agenteId === conversation.agenteId && a.conversaId !== id,
        )
      : []),
  ].filter((a, i, l) => l.findIndex((x) => x.id === a.id) === i)

  useConversationScroll(() => {
    const r = scroll.current
    if (!r || !messages) return
    if (!opened.current) {
      opened.current = true
      const requested = routeMemory ? null : linkMessage(location.search)
      const target = requested ? document.getElementById(`msg-${requested}`) : null
      if (requested) history.replaceState(null, '', withoutMessage(location.pathname, location.search))
      if (target && requested) {
        r.scrollTop = target.offsetTop - (r.clientHeight - target.offsetHeight) / 2
        pasted.current = false
        setLonge(true)
        setEnabled(requested)
        return
      }
      const line = document.getElementById('linha-novas')
      if (line && r.scrollHeight - line.offsetTop > 2 * r.clientHeight) {
        r.scrollTop = line.offsetTop - 12
        pasted.current = false
        setLonge(true)
      } else r.scrollTop = r.scrollHeight
      return
    }
    const lastOne = messages[messages.length - 1]
    const el = lastOne ? document.getElementById(`msg-${lastOne.id}`) : null
    const action = decideScroll({
      noFim: pasted.current,
      lendoResposta: readingResponse,
      minha: Boolean(lastOne && my(lastOne, eu) && pasted.current),
      deAgente: lastOne?.autorTipo === 'agent',
      alturaUltima: el?.offsetHeight ?? 0,
      visivel: r.clientHeight,
      jaAbriu: Boolean(lastOne && startOpen.current === lastOne.id),
    })
    if (action === 'fim') r.scrollTop = r.scrollHeight
    if (action === 'inicio' && el && lastOne) {
      startOpen.current = lastOne.id
      r.scrollTop = el.offsetTop - 12
      pasted.current = false
      setReadingResponse(true)
    }
  }, [messages, active.length, pending.length, typing, readingResponse])

  const ready = Boolean(conversation && messages && panel)
  useOnResize(scroll, () => keepAtEnd(scroll.current, opened.current && pasted.current), [id, ready])

  const goToEnd = () => {
    const r = scroll.current
    if (!r) return
    const line = document.getElementById('linha-novas')
    const inLine = !readingResponse && line && line.offsetTop - 12 > r.scrollTop + r.clientHeight
    const top = inLine ? line.offsetTop - 12 : r.scrollHeight
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    r.scrollTo({ top, behavior: reduced ? 'auto' : 'smooth' })
    if (!inLine) {
      pasted.current = true
      setReadingResponse(false)
      setArrived([])
    }
  }

  const agent = useMemo(
    () =>
      conversation?.agenteId ? (panel?.agentes.find((a) => a.id === conversation.agenteId) ?? null) : null,
    [conversation, panel],
  )
  const machineWithScreen = useMachineWithScreen(agent)

  useEvent('janela', 'keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f') {
      e.preventDefault()
      setSearch((b) => b ?? '')
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'ArrowDown') {
      const t = e.target as HTMLElement | null
      if (!t?.closest('textarea, input, [contenteditable="true"]')) e.preventDefault()
      goToEnd()
    }
  })
  const term = search?.trim().toLowerCase() ?? ''
  const findings = useMemo(
    () =>
      term && messages ? messages.filter((m) => m.texto.toLowerCase().includes(term)).map((m) => m.id) : [],
    [term, messages],
  )
  const atual = findings.length
    ? findings[((finding % findings.length) + findings.length) % findings.length]
    : undefined
  useScrollUntil(
    () => {
      if (!atual) return null
      pasted.current = false
      return document.getElementById(`msg-${atual}`)
    },
    [atual],
    { block: 'center' },
  )
  const [backgrounds] = useBackgrounds(ws)
  if (error) return <p className="pagina erro-texto">{error}</p>
  if (!conversation || !messages || !panel) return <div className="carregando" aria-busy="true" />

  const channel = conversation.tipo === 'channel'
  const severalVoices =
    channel || new Set(messages.filter((x) => x.autorTipo === 'agent').map((x) => x.autorId)).size > 1
  const ctx = myContext(panel, eu)
  const canChannel = (action: 'enviar' | 'chamar') =>
    !channel || canInChannel(action, eu, ctx, conversation.permissoes ?? []).pode
  const canSend = canChannel('enviar')
  const canCall = canChannel('chamar')
  const canSpeakHere = !agent || canSpeak(eu, agent, ctx)
  const conversationName = channel ? `#${conversation.nome}` : (agent?.nome ?? conversation.nome)
  const backgroundColor = !channel && agent ? (agentColor[agent.cor] ?? 'var(--acento)') : 'var(--acento)'
  const howIDidIt = panel.workspace.ajustes.comoFizAberto
  const withoutRequest = !messages.some((m) => m.autorTipo === 'person')
  const thinking = agent && (agent.estado === 'thinking' || active.some((e) => willStart(e)))
  const redoId = active.length ? null : redoableReply(eu, conversation, messages, panel.agentes, ctx)
  const arrivals = arrivalsSummary(arrived, nameOf, personName())
  const label = buttonLabel(arrivals, readingResponse)
  const showButton = readingResponse || arrivals.n > 0 || longe

  return (
    <div className="conversa-tela">
      <section className="conversa-coluna">
        <header className="conversa-topo">
          <button
            type="button"
            className="conversa-topo-botao so-celular"
            aria-label={t('shell.top.back')}
            onClick={() => history.back()}
          >
            <Icon nome="esquerda" tamanho={18} />
          </button>
          {agent ? (
            <Broto
              cor={agent.cor}
              agenteId={agent.id}
              estado={agent.estado}
              expressao={agent.expressao}
              tamanho={30}
            />
          ) : (
            <span className="conversa-topo-hash" aria-hidden="true">
              #
            </span>
          )}
          <div className="conversa-topo-nome">
            <h1 aria-label={conversationName}>{agent && !channel ? agent.nome : conversation.nome}</h1>
            {(agent?.funcao || (channel && conversation.descricao)) && (
              <span className="conversa-topo-funcao">{agent ? agent.funcao : conversation.descricao}</span>
            )}
            {agent && !channel && <TopState agente={agent} />}
          </div>
          <span className="espaco" />
          {channel && participants.length > 0 && (
            <span className="conversa-topo-gente">
              <span aria-hidden="true">
                {participants.slice(0, 4).map((p) => (
                  <AvatarAuthor key={p.id} tipo={p.tipo} id={p.id} tamanho={22} />
                ))}
              </span>
              {plural('chat.header.inChannel', participants.length)}
            </span>
          )}
          {agent && active.some((e) => e.estado === 'running') && (
            <button
              type="button"
              className="conversa-topo-detalhes"
              onClick={() => {
                if (machineWithScreen) return setFullScreen(true)
                setSeeScreen(true)
                if (!openPanel) alternaPainel()
              }}
            >
              <Icon nome="computador" tamanho={16} />
              <span>{t('chat.header.screen')}</span>
            </button>
          )}
          <button
            type="button"
            className="conversa-topo-botao"
            aria-label={t('chat.search.open')}
            title={t('chat.search.open')}
            aria-expanded={search !== null}
            onClick={() => setSearch((v) => (v === null ? '' : null))}
          >
            <Icon nome="busca" tamanho={17} />
          </button>
          <ConversationMenu
            ws={ws}
            conversaId={id}
            chave={conversation.agenteId ?? id}
            agente={agent ?? undefined}
            vazia={messages.length === 0}
            busca={() => setSearch((v) => v ?? '')}
          />
          <button
            type="button"
            className="conversa-topo-detalhes"
            aria-pressed={openPanel}
            title={openPanel ? t('shell.top.closePanelKey') : t('shell.top.openPanelKey')}
            onClick={() => {
              setSeeScreen(false)
              alternaPainel()
            }}
          >
            <Icon nome="painel" tamanho={16} />
            <span>{t('chat.header.details')}</span>
          </button>
        </header>
        {agent?.pausado && <PausedBand agente={agent} />}
        {fullScreen && agent && <AgentScreen agent={agent} close={() => setFullScreen(false)} />}
        {search !== null && (
          <form
            className="busca-conversa"
            onSubmit={(e) => {
              e.preventDefault()
              setFinding((n) => n + 1)
            }}
          >
            <Icon nome="busca" tamanho={15} />
            <input
              autoFocus
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setFinding(0)
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setSearch(null)
                if (e.key === 'Enter' && e.shiftKey) {
                  e.preventDefault()
                  setFinding((n) => n - 1)
                }
              }}
              placeholder={t('chat.search.in', { nome: conversationName })}
              aria-label={t('chat.search.label')}
            />
            <span className="discreto pequeno">
              {term
                ? findings.length
                  ? t('chat.search.position', { i: findings.indexOf(atual ?? '') + 1, n: findings.length })
                  : t('chat.search.nothing')
                : ''}
            </span>
            <button
              type="button"
              className="botao-icone"
              aria-label={t('chat.search.previous')}
              disabled={!findings.length}
              onClick={() => setFinding((n) => n - 1)}
            >
              <Icon nome="cima" tamanho={15} />
            </button>
            <button
              type="button"
              className="botao-icone"
              aria-label={t('chat.search.next')}
              disabled={!findings.length}
              onClick={() => setFinding((n) => n + 1)}
            >
              <Icon nome="baixo" tamanho={15} />
            </button>
            <button
              type="button"
              className="botao-icone"
              aria-label={t('chat.search.close')}
              onClick={() => setSearch(null)}
            >
              <Icon nome="x" tamanho={15} />
            </button>
          </form>
        )}
        <div
          className="lugar-area fundo-conversa"
          data-fundo={backgroundOf(backgrounds, id)}
          style={{ '--fundo-cor': backgroundColor } as CSSProperties}
        >
          <section
            className="linha-tempo"
            ref={scroll}
            // biome-ignore lint/a11y/noNoninteractiveTabindex: the list scrolls by keyboard and Esc removes the "New" line
            tabIndex={0}
            aria-label={t('chat.messagesOf', { nome: conversationName })}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && e.target === e.currentTarget) setNewSince(null)
            }}
            onScroll={(e) => {
              const r = e.currentTarget
              const dist = r.scrollHeight - r.scrollTop - r.clientHeight
              pasted.current = dist < 80
              const l = dist > r.clientHeight
              if (l !== longe) setLonge(l)
              if (pasted.current) {
                if (arrived.length) setArrived([])
                if (readingResponse) setReadingResponse(false)
              }
            }}
          >
            {withoutRequest && agent && (
              <EmptyConversation
                agente={agent}
                habilidades={panel.habilidades}
                digitando={typing}
                envia={(text) => api.envia(ws, id, text)}
              />
            )}
            {channel && messages.length === 0 && (
              <div className="vazio-agente">
                <span className="canal-icone enorme">
                  <Icon nome="hash" tamanho={34} />
                </span>
                <h2>
                  <span className="vazio-cinza">#{conversation.nome}</span>
                  <br />
                  {t('chat.empty.channelStart')}
                </h2>
                <p className="discreto">{t('chat.empty.channelHint')}</p>
              </div>
            )}
            {messages.map((m, i) => {
              const ant = messages[i - 1]
              const sep = needsSeparator(m, ant)
              return (
                <div
                  key={m.id}
                  id={`msg-${m.id}`}
                  className={`linha-msg ${m.criadoEm > openIn ? `chega chega-${m.autorTipo}` : ''} ${findings.includes(m.id) ? 'achada' : ''} ${m.id === atual ? 'achada-atual' : ''} ${m.id === enabled ? 'msg-ligada' : ''}`}
                >
                  {sep && <Separator em={m.criadoEm} />}
                  {m.id === newSince && <NewLine />}
                  <ChatBubble
                    m={m}
                    aprovacoes={approvals}
                    canal={severalVoices}
                    agrupada={!sep && merge(m, ant)}
                    comoFizAberto={howIDidIt}
                    abreThread={(t) => go(`/w/${ws}/c/${id}/t/${t}`)}
                    edita={(mid, t) => api.editaMensagem(ws, mid, t)}
                    aoEditar={agent ? () => react(agent.id, 'inclina-curioso') : undefined}
                    refaz={m.id === redoId ? () => api.refaz(ws, id).catch(() => {}) : undefined}
                    viraRegra={
                      conversation.tipo === 'direct' && agent?.acessos.comandos === 'escrever'
                        ? (t) => api.envia(ws, id, ruleRequest(t)).catch(() => {})
                        : undefined
                    }
                    link={routeMemory ? undefined : messageLink(location.origin, ws, id, m.id)}
                  />
                </div>
              )
            })}
            {thinking && (
              <output className="pensando-linha" aria-label={t('chat.thinking.label', { nome: agent.nome })}>
                <Broto cor={agent.cor} agenteId={agent.id} estado="thinking" tamanho={28} />
                <span className="pensando-texto">
                  {agent.atividade || t('chat.thinking.default')}
                  <span className="reticencias" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                </span>
              </output>
            )}
          </section>
          {showButton && (
            <button
              type="button"
              className={`ir-fim${label.texto ? ' pilula' : ''}${readingResponse ? ' fim-resposta' : arrivals.marcaram ? ' marcada' : ''}`}
              aria-label={label.aria}
              title={t('chat.jump.title')}
              onClick={goToEnd}
            >
              <Icon nome="baixo" tamanho={14} />
              {label.texto && <span className="ir-fim-conta">{label.texto}</span>}
              {!readingResponse && arrivals.n > 0 && (
                <span className="ir-fim-quem">
                  {arrivals.marcaram ? t('chat.jump.mentioned') : arrivals.quem}
                </span>
              )}
            </button>
          )}
        </div>
        <output className="so-leitor">{announced}</output>

        <div className="conversa-rodape">
          <ResumoDeVolta />
          <NeedsFromYou aprovacoes={pending} />
          {conversation.tipo === 'direct' && conversation.agenteId && (
            <OtherPlaceQuestions agenteId={conversation.agenteId} conversaId={id} />
          )}
          <WaitingResponses ativas={pending.length ? active.filter((e) => e.estado !== 'waiting') : active} />
          {!canSend || !canSpeakHere ? (
            <p className="campo-bloqueado">
              <Icon nome="cadeado" tamanho={14} />
              {!canSend
                ? t('chat.blocked.cannotSend', { nome: conversation.nome })
                : t('chat.blocked.cannotTalk', { nome: agent?.nome ?? t('chat.blocked.thisAgent') })}{' '}
              {channel ? t('chat.blocked.askChannel') : t('chat.blocked.askAgent')}
            </p>
          ) : (
            <>
              <ConversationScheduled ws={ws} conversaId={id} threadId={null} field={field} />
              {conversation.tipo === 'direct' && conversation.agenteId === mainId && <TeamChips />}
              {!channel && agent && (
                <ScopeRow
                  ws={ws}
                  conversationId={id}
                  agentId={agent.id}
                  canChangeAgent={manage(panel, eu, agent)}
                  apps={hasAppAccess(agent.acessos)}
                />
              )}
              <DraftField
                ref={field}
                chave={{ pessoa: eu, ws, conversa: id, thread: null }}
                anuncia={notify}
                agenda={async (text, when) => {
                  await api.agendaMensagem(ws, id, text, when)
                  notify(t('chat.compose.scheduled'))
                }}
                para={conversationName}
                agente={agent}
                onDigitando={setTyping}
                trabalhando={active.some((e) => e.estado !== 'waiting' && !paused(e))}
                parar={() => {
                  for (const e of active) if (e.estado !== 'waiting' && !paused(e)) api.para(ws, e.id)
                }}
                anexa={(f) => api.anexa(ws, id, f)}
                envia={async (text, attachments, voice) => {
                  pasted.current = true
                  setNewSince(null)
                  setArrived([])
                  setReadingResponse(false)
                  await api.envia(ws, id, text, null, attachments, voice)
                }}
                placeholder={
                  channel
                    ? canCall
                      ? t('chat.compose.channelPlaceholder', { nome: conversationName })
                      : t('chat.compose.channelNoCall', { nome: conversationName })
                    : undefined
                }
              />
            </>
          )}
          {agent && <ModelAgent agente={agent} />}
        </div>
      </section>

      {thread ? (
        <Thread
          conversaId={id}
          threadId={thread}
          anuncia={notify}
          aprovacoes={approvals}
          canal={severalVoices}
          fecha={() => go(`/w/${ws}/c/${id}`)}
        />
      ) : openPanel ? (
        agent ? (
          <AgentPanel
            key={`${agent.id}${seeScreen}`}
            agenteId={agent.id}
            naTela={seeScreen}
            fecha={() => {
              setSeeScreen(false)
              alternaPainel()
            }}
          />
        ) : channel ? (
          <ChannelPanel conversa={conversation} participantes={participants} fecha={alternaPainel} />
        ) : null
      ) : null}
    </div>
  )
}

function Thread({
  conversaId,
  threadId,
  anuncia,
  aprovacoes,
  canal,
  fecha,
}: {
  conversaId: string
  threadId: string
  anuncia: (text: string) => void
  aprovacoes: Approval[]
  canal: boolean
  fecha: () => void
}) {
  const { t, plural } = useT()
  const ws = useEstado((e) => e.ws) as string
  const eu = useEstado((e) => e.conta?.pessoa?.id) ?? ''
  const howIDidIt = useEstado((e) => e.painel?.workspace.ajustes.comoFizAberto ?? false)
  const [ms, setMs] = useState<Msg[]>([])
  const field = useRef<FieldHandle>(null)
  useLoad(() => api.mensagens(ws, conversaId, threadId).then(setMs), [ws, conversaId, threadId])
  useNotices((a) => {
    if (a.tipo === 'mensagem' && a.mensagem.threadId === threadId)
      setMs((l) => (l.some((m) => m.id === a.mensagem.id) ? l : [...l, a.mensagem]))
  })
  return (
    <aside className="painel-direito" aria-label={t('chat.thread.title')}>
      <header className="painel-topo">
        <span className="painel-titulo">{t('chat.thread.title')}</span>
        <span className="discreto pequeno">{plural('chat.thread.replies', Math.max(0, ms.length - 1))}</span>
        <span className="espaco" />
        <DownloadConversation
          ws={ws}
          conversaId={conversaId}
          threadId={threadId}
          vazia={ms.length === 0}
          className="topo-botao topo-botao-32"
          rotulo={t('chat.download.thread')}
          tamanho={16}
        />
        <button type="button" className="topo-botao" aria-label={t('chat.thread.close')} onClick={fecha}>
          <Icon nome="x" tamanho={16} />
        </button>
      </header>
      <div className="linha-tempo estreita">
        {ms.map((m, i) => (
          <ChatBubble
            key={m.id}
            m={m}
            aprovacoes={aprovacoes}
            canal={canal}
            agrupada={merge(m, ms[i - 1])}
            comoFizAberto={howIDidIt}
          />
        ))}
      </div>
      <div className="conversa-rodape">
        <ConversationScheduled ws={ws} conversaId={conversaId} threadId={threadId} field={field} />
        <DraftField
          ref={field}
          chave={{ pessoa: eu, ws, conversa: conversaId, thread: threadId }}
          anuncia={anuncia}
          para={t('chat.thread.to')}
          placeholder={t('chat.thread.reply')}
          envia={async (text) => {
            await api.envia(ws, conversaId, text, threadId)
          }}
          agenda={async (text, when) => {
            await api.agendaMensagem(ws, conversaId, text, when, threadId)
            anuncia(t('chat.compose.scheduled'))
          }}
        />
      </div>
    </aside>
  )
}
