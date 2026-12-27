import { brotoColor } from '@broto/tokens'
import {
  type Approval,
  brokenSummary,
  isWaiting,
  type Message as Msg,
  type Part,
  REACTION_EMOJIS,
  readableSize,
  type Step,
} from '@broto/types'
import { type ReactNode, useState } from 'react'
import { api, decisionError } from '../../client/api'
import { reload, useAppState } from '../../client/store'
import { AccountError } from '../../common/AccountError'
import {
  ChangeCard,
  ChoiceCard,
  FormQuestion,
  FormSecret,
  MemoryCard,
  PageCard,
  PollCard,
  SpeechCard,
} from '../../common/Cards'
import { DelegationCard } from '../../common/Delegation'
import { currentLanguage, t, useT } from '../../common/i18n'
import { ProposalCard } from '../../common/Management'
import { authorName } from '../../common/pieces'
import { FormScreenHelp } from '../../common/ScreenHelp'
import { TextBlock, type TextPiece, textPieces } from '../../common/TextBlock'
import { approve, handledBy } from '../../common/team'
import { useRememberPending } from '../../hooks/approvals'
import { useEvent } from '../../hooks/event'
import { ApproveButton, type HowApproved } from '../../primitives/ApproveButton'
import { Broto } from '../../primitives/Broto'
import { baseHour, initial, when } from '../../primitives/base'
import { Icon } from '../../primitives/Icon'
import { clock } from '../../primitives/recorder'
import { CartaoAprovacao, rememberPending } from './ApprovalCard'
import { firstLink } from './firstLink'
import { PreviewOfLink } from './LinkPreview'
import { StoppedLine } from './StoppedLine'
import { UnansweredCard } from './UnansweredCard'

const ownOrigin = typeof location === 'undefined' ? '' : location.origin

function dataSeparator(ts: number) {
  const d = new Date(ts)
  const today = new Date().setHours(0, 0, 0, 0)
  if (ts >= today) return t('chat.date.today', { hora: baseHour(ts) })
  if (ts >= today - 864e5) return t('chat.date.yesterday', { hora: baseHour(ts) })
  return `${d
    .toLocaleDateString(currentLanguage(), { weekday: 'short', day: 'numeric', month: 'short' })
    .replace(/\./g, '')}, ${baseHour(ts)}`
}

export const needsSeparator = (m: Msg, ant: Msg | undefined) =>
  !ant ||
  m.criadoEm - ant.criadoEm > 3_600_000 ||
  new Date(m.criadoEm).getDate() !== new Date(ant.criadoEm).getDate()

export function Separator({ at }: { at: number }) {
  return (
    <div className="separador-data">
      <time dateTime={new Date(at).toISOString()}>{dataSeparator(at)}</time>
    </div>
  )
}

export function StepCard({ items, open: inicial }: { items: Step[]; open: boolean }) {
  const { plural } = useT()
  const [aberto, setOpen] = useState(inicial)
  const done = items.filter((p) => p.estado === 'feito').length
  const failed = items.some((p) => p.estado === 'falhou')
  const running = items.some((p) => p.estado === 'rodando')
  const ms = items.length > 1 ? (items.at(-1)?.em ?? 0) - (items[0]?.em ?? 0) : 0
  const time =
    ms >= 60_000 ? `${Math.round(ms / 60_000)} min` : ms >= 1000 ? `${Math.round(ms / 1000)} s` : ''
  return (
    <div className={`cartao-passos ${aberto ? 'aberto' : ''}`}>
      <button
        type="button"
        className="cartao-passos-topo"
        aria-expanded={aberto}
        onClick={() => setOpen((v) => !v)}
      >
        {running ? (
          <span className="girando" />
        ) : (
          <Icon name={failed ? 'falhou' : 'feito'} size={16} className={failed ? 'papel-texto-erro' : ''} />
        )}
        <span>
          {running
            ? plural('chat.steps.progress', items.length, { feitos: done })
            : plural('chat.steps.total', items.length)}
          {time ? ` · ${time}` : ''}
        </span>
        <Icon name={aberto ? 'baixo' : 'direita'} size={14} />
      </button>
      {aberto && (
        <ol>
          {items.map((p, i) => (
            <li key={i} className={`passo-linha passo-${p.estado}`}>
              {p.estado === 'rodando' ? (
                <span className="girando pequeno" />
              ) : (
                <Icon
                  name={p.estado === 'feito' ? 'ok' : p.estado === 'falhou' ? 'x' : 'cadeado'}
                  size={13}
                />
              )}
              <TextBlock text={p.texto} />
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

export function FileCard({ part }: { part: Extract<Part, { tipo: 'delivery' }> }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const url = api.urlEntrega(ws, part.entregaId)
  const summary = brokenSummary(part.resumo) ? '' : part.resumo
  if (['webm', 'mp4', 'm4v', 'mov'].includes(part.formato))
    return (
      <figure className="imagem-entregue video-entregue">
        <video src={url} controls preload="metadata">
          <track kind="captions" />
        </video>
        <figcaption>
          <a href={url} download title={t('chat.file.download')}>
            {summary ? `${part.titulo} · ${summary}` : part.titulo}
          </a>
        </figcaption>
      </figure>
    )
  if (['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(part.formato))
    return (
      <figure className="imagem-entregue">
        <a href={url} target="_blank" rel="noreferrer" title={part.titulo}>
          <img src={url} alt={part.titulo} loading="lazy" />
        </a>
        <figcaption>{summary ? `${part.titulo} · ${summary}` : part.titulo}</figcaption>
      </figure>
    )
  return (
    <div className="cartao-arquivo">
      <span className="arquivo-icone">{part.formato.toUpperCase()}</span>
      <span className="arquivo-textos">
        <span className="arquivo-nome">{part.titulo}</span>
        <span className="arquivo-sub">{summary || t('chat.file.delivered')}</span>
      </span>
      <a
        className="link-botao"
        href={url}
        download
        aria-label={t('chat.file.downloadNamed', { titulo: part.titulo })}
      >
        {t('chat.file.download')}
      </a>
      <a
        className="botao botao-secundario botao-p"
        href={url}
        target="_blank"
        rel="noreferrer"
        aria-label={t('chat.file.openNamed', { titulo: part.titulo })}
      >
        {t('chat.file.open')}
      </a>
    </div>
  )
}

export function AvatarAuthor({
  type,
  id,
  size = 30,
}: {
  type: Msg['autorTipo']
  id: string | null
  size?: number
}) {
  const agent = useAppState((e) =>
    type === 'agent' ? e.painel?.agentes.find((a) => a.id === id) : undefined,
  )
  const person = useAppState((e) =>
    type === 'person' ? e.painel?.membros.find((m) => m.id === id) : undefined,
  )
  if (agent)
    return (
      <Broto
        color={agent.cor}
        state={agent.estado}
        expression={agent.expressao}
        agentId={agent.id}
        size={size}
      />
    )
  return (
    <span className="avatar-pessoa" style={{ width: size, height: size, fontSize: size * 0.36 }}>
      {type === 'system' ? (
        <Icon name="ia" size={size * 0.5} />
      ) : type === 'integration' ? (
        <Icon name="tomada" size={size * 0.5} />
      ) : (
        initial(person?.nome ?? '?')
      )}
    </span>
  )
}

export function ChatBubble({
  m,
  approvals,
  channel,
  grouped,
  comoFizAberto,
  onOpenThread,
  edita,
  aoEditar,
  redo,
  onMakeRule,
  link,
}: {
  m: Msg
  approvals: Approval[]
  channel: boolean
  grouped: boolean
  comoFizAberto: boolean
  onOpenThread?: ((id: string) => void) | undefined
  edita?: ((id: string, text: string) => Promise<unknown>) | undefined
  aoEditar?: (() => void) | undefined
  redo?: (() => void) | undefined
  onMakeRule?: ((text: string) => void) | undefined
  link?: string | undefined
}) {
  const { t, plural } = useT()
  const panel = useAppState((e) => e.painel)
  const account = useAppState((e) => e.conta)
  const [copied, setCopied] = useState(false)
  const [copiedLink, setCopiedLink] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  const [palette, setPalette] = useState(false)
  const ws = useAppState((e) => e.ws)
  useEvent(
    'documento',
    'keydown',
    (e) => {
      if (e.key !== 'Escape') return
      e.preventDefault()
      setPalette(false)
    },
    { ligado: palette },
  )
  if (!panel) return null
  const eu = account?.pessoa?.id
  const react = (emoji: string) => {
    setPalette(false)
    if (ws) api.reage(ws, m.id, emoji).catch(() => {})
  }
  const nameOf = (q: { tipo: 'person' | 'agent'; id: string }) =>
    q.tipo === 'person' && q.id === eu
      ? t('chat.msg.you')
      : q.tipo === 'agent'
        ? (panel.agentes.find((a) => a.id === q.id)?.nome ?? t('chat.msg.anAgent'))
        : (panel.membros.find((p) => p.id === q.id)?.nome ?? t('chat.msg.someone'))
  const my = m.autorTipo === 'person' && m.autorId === eu
  const system = m.autorTipo === 'system'
  const agent = m.autorTipo === 'agent' ? panel.agentes.find((a) => a.id === m.autorId) : undefined
  const name = authorName(m, panel.agentes, panel.membros, panel.integracoes)
  const first = account?.pessoa?.nome.split(' ')[0]?.toLowerCase()
  const showAuthor = channel && !my && !grouped
  const nameColor = agent && agent.cor in brotoColor ? `var(--nome-${agent.cor})` : undefined

  const steps = m.partes.filter((p) => p.tipo === 'steps')
  const inside: ReactNode[] = []
  const attached: ReactNode[] = []
  const outside: ReactNode[] = []
  const unanswered = m.partes.find((p) => p.tipo === 'unanswered')
  const text = (unanswered && !unanswered.cut) || isWaiting(m) ? '' : m.texto
  m.partes.forEach((p, i) => {
    if (p.tipo === 'delivery') attached.push(<FileCard key={i} part={p} />)
    else if (p.tipo === 'memory') inside.push(<MemoryCard key={i} part={p} agentId={m.autorId ?? ''} />)
    else if (p.tipo === 'page') inside.push(<PageCard key={i} part={p} />)
    else if (p.tipo === 'delegation') inside.push(<DelegationCard key={i} delegationId={p.delegacaoId} />)
    else if (p.tipo === 'speech') inside.push(<SpeechCard key={i} part={p} />)
    else if (p.tipo === 'change') inside.push(<ChangeCard key={i} part={p} />)
    else if (p.tipo === 'proposal') inside.push(<ProposalCard key={i} id={p.propostaId} />)
    else if (p.tipo === 'error' && !unanswered) inside.push(<AccountError key={i} part={p} compact />)
    else if (p.tipo === 'choices') outside.push(<ChoiceCard key={i} messageId={m.id} part={p} />)
    else if (p.tipo === 'poll') outside.push(<PollCard key={i} messageId={m.id} part={p} />)
    else if (p.tipo === 'attachment') attached.push(<MessageAttachment key={i} attachment={p} />)
    else if (p.tipo === 'approval') {
      const approval = approvals.find((a) => a.id === p.aprovacaoId)
      if (approval && approval.estado !== 'pending')
        outside.push(<CartaoAprovacao key={i} approval={approval} />)
    }
  })
  const previewLink = m.autorTipo !== 'system' ? firstLink(m.texto, ownOrigin) : null
  if (previewLink) attached.push(<PreviewOfLink key="previa" url={previewLink} />)
  const pieces: TextPiece[] = my ? (text.trim() ? [{ kind: 'prose', text }] : []) : textPieces(text)
  const lastProse = pieces.at(-1)?.kind === 'prose' ? pieces.length - 1 : -1
  const bubbleNames = first ? [first] : []

  const stopped = m.partes.find((p) => p.tipo === 'stopped')
  if (system && stopped) return <StoppedLine part={stopped} />

  if (system)
    return (
      <div className="msg-sistema">
        <TextBlock text={m.texto} />
      </div>
    )

  return (
    <article
      className={`msg ${my ? 'msg-minha' : 'msg-outra'} ${grouped ? 'agrupada' : ''} ${channel ? 'no-canal' : ''}`}
    >
      {!my && (channel || agent) && (
        <span className="msg-avatar">
          {!grouped && <AvatarAuthor type={m.autorTipo} id={m.autorId} size={28} />}
        </span>
      )}
      <div className="msg-coluna">
        {showAuthor && (
          <span className="msg-nome" style={nameColor ? { color: nameColor } : undefined}>
            {name}
            {m.autorTipo === 'integration' && <span className="chip-mcp">{t('chat.msg.app')}</span>}
          </span>
        )}
        {channel && my && !grouped && null}
        {steps.map((p, i) =>
          p.tipo === 'steps' ? (
            <StepCard key={`p${i}`} items={p.itens} open={comoFizAberto || Boolean(unanswered)} />
          ) : null,
        )}
        {editing !== null ? (
          <form
            className="bolha bolha-editando"
            onSubmit={async (e) => {
              e.preventDefault()
              if (!editing.trim() || !edita) return
              await edita(m.id, editing.trim())
              setEditing(null)
            }}
          >
            <textarea
              autoFocus
              value={editing}
              rows={Math.min(8, editing.split('\n').length + 1)}
              onChange={(e) => setEditing(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault()
                  setEditing(null)
                }
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  e.currentTarget.form?.requestSubmit()
                }
              }}
              aria-label={t('chat.msg.editLabel')}
            />
            <span className="linha">
              <button type="button" className="botao botao-fantasma botao-p" onClick={() => setEditing(null)}>
                {t('chat.msg.cancel')}
              </button>
              <button type="submit" className="botao botao-principal botao-p" disabled={!editing.trim()}>
                {t('chat.msg.save')}
              </button>
            </span>
          </form>
        ) : (
          <>
            {pieces.map((p, i) => (
              <div key={i} className={p.kind === 'prose' ? 'bolha' : 'msg-bloco'}>
                <TextBlock text={p.text} names={bubbleNames} />
                {i === lastProse && inside}
              </div>
            ))}
            {lastProse < 0 && inside.length > 0 && <div className="bolha">{inside}</div>}
            {attached}
          </>
        )}
        {unanswered && (
          <UnansweredCard part={unanswered} withText={Boolean(text.trim())} withSteps={steps.length > 0} />
        )}
        {outside}
        {m.reacoes?.length ? (
          <div className="msg-reacoes">
            {m.reacoes.map((r) => {
              const myReaction = r.quem.some((q) => q.tipo === 'person' && q.id === eu)
              return (
                <button
                  key={r.emoji}
                  type="button"
                  className="msg-reacao"
                  aria-pressed={myReaction}
                  title={plural('chat.msg.reacted', r.quem.length, {
                    quem: r.quem.map(nameOf).join(', '),
                    emoji: r.emoji,
                  })}
                  onClick={() => react(r.emoji)}
                >
                  <span aria-hidden="true">{r.emoji}</span> {r.quem.length}
                </button>
              )
            })}
          </div>
        ) : null}
        {palette && (
          <fieldset className="msg-paleta">
            <legend className="so-leitor">{t('chat.msg.react')}</legend>
            {REACTION_EMOJIS.map((e) => (
              <button
                key={e}
                type="button"
                aria-label={t('chat.msg.reactWith', { emoji: e })}
                onClick={() => react(e)}
              >
                {e}
              </button>
            ))}
          </fieldset>
        )}
        {onOpenThread && m.respostas ? (
          <button type="button" className="msg-respostas" onClick={() => onOpenThread(m.id)}>
            <Icon name="conversa" size={13} /> {plural('chat.msg.replies', m.respostas)}
          </button>
        ) : null}
      </div>
      <div className="msg-acoes">
        <time className="msg-hora" dateTime={new Date(m.criadoEm).toISOString()}>
          {baseHour(m.criadoEm)}
        </time>
        <button
          type="button"
          aria-label={t('chat.msg.react')}
          title={t('chat.msg.react')}
          aria-expanded={palette}
          onClick={() => setPalette((v) => !v)}
        >
          <Icon name={palette ? 'x' : 'estrela'} size={14} />
        </button>
        {m.texto.trim() && (
          <button
            type="button"
            aria-label={t('chat.msg.copy')}
            title={copied ? t('chat.msg.copied') : t('chat.msg.copy')}
            onClick={() => {
              navigator.clipboard?.writeText(m.texto).then(() => {
                setCopied(true)
                setTimeout(() => setCopied(false), 1200)
              })
            }}
          >
            <Icon name={copied ? 'ok' : 'copiar'} size={14} />
          </button>
        )}
        {link && (
          <button
            type="button"
            aria-label={t('chat.msg.copyLink')}
            title={copiedLink ? t('chat.msg.linkCopied') : t('chat.msg.copyLink')}
            onClick={() => {
              navigator.clipboard?.writeText(link).then(() => {
                setCopiedLink(true)
                setTimeout(() => setCopiedLink(false), 1200)
              })
            }}
          >
            <Icon name={copiedLink ? 'ok' : 'link'} size={14} />
          </button>
        )}
        {onOpenThread && (
          <button
            type="button"
            aria-label={t('chat.msg.replyInThread')}
            title={t('chat.msg.replyInThread')}
            onClick={() => onOpenThread(m.id)}
          >
            <Icon name="conversa" size={14} />
          </button>
        )}
        {my && edita && editing === null && (
          <button
            type="button"
            aria-label={t('chat.msg.edit')}
            title={t('chat.msg.edit')}
            onClick={() => {
              setEditing(m.texto)
              aoEditar?.()
            }}
          >
            <Icon name="lapis" size={14} />
          </button>
        )}
        {my && onMakeRule && m.texto.trim() && (
          <button
            type="button"
            aria-label={t('chat.msg.makeRule')}
            title={t('chat.msg.makeRuleHint')}
            onClick={() => onMakeRule(m.texto)}
          >
            <Icon name="escudo" size={14} />
          </button>
        )}
        {redo && (
          <button type="button" aria-label={t('chat.msg.redo')} title={t('chat.msg.redo')} onClick={redo}>
            <Icon name="reiniciar" size={14} />
          </button>
        )}
      </div>
    </article>
  )
}

export function NeedsFromYou({ approvals }: { approvals: Approval[] }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const agents = useAppState((e) => e.painel?.agentes) ?? []
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const panel = useAppState((e) => e.painel)
  const eu = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  useRememberPending(approvals, rememberPending)
  if (!approvals.length) return null
  const decido = (approval: Approval) => {
    const agentEntry = agents.find((x) => x.id === approval.agenteId)
    return !panel || !agentEntry || approve(panel, eu, agentEntry)
  }
  const decideWho = (approval: Approval) => {
    const agentEntry = agents.find((x) => x.id === approval.agenteId)
    const id = agentEntry && panel ? handledBy(panel, agentEntry) : null
    return (id && panel?.membros.find((m) => m.id === id)?.nome) || t('chat.needs.whoCares')
  }
  const decide = async (
    approval: Approval,
    d: 'approved' | 'declined',
    always = false,
    how?: HowApproved,
  ) => {
    setBusy(approval.id)
    setError('')
    try {
      await api.decide(ws, approval.id, d, always, how, approval.versao)
    } catch (e) {
      setError(decisionError(e, () => reload().catch(() => {})))
    } finally {
      setBusy('')
    }
  }
  return (
    <div className="precisa-lista">
      {approvals.map((approval, n) => (
        <section key={approval.id} className="cartao-precisa" aria-label={t('chat.needs.label')}>
          <header className="precisa-topo">
            <span className="precisa-ponto" aria-hidden="true" />
            <strong>{t('chat.needs.label')}</strong>
            {approvals.length > 1 && (
              <span>{t('chat.needs.position', { i: n + 1, n: approvals.length })}</span>
            )}
            {(approval.irreversivel || approval.risco === 'high') && (
              <span className="precisa-risco">
                {approval.irreversivel ? t('chat.needs.irreversible') : t('chat.needs.risky')}
              </span>
            )}
            <span className="espaco" />
            <span>{when(approval.criadoEm)}</span>
          </header>
          <h2 className="precisa-titulo">{approval.titulo}</h2>
          {!decido(approval) ? (
            <p className="discreto pequeno pedido-de-outro">
              <Icon name="cadeado" size={12} /> {t('chat.needs.decidedBy', { quem: decideWho(approval) })}
            </p>
          ) : approval.ferramenta === 'cofre_pedir' ? (
            <FormSecret approval={approval} />
          ) : approval.ferramenta === 'ask' ? (
            <FormQuestion approval={approval} />
          ) : approval.ferramenta === 'ask_help_on_screen' ? (
            <FormScreenHelp approval={approval} />
          ) : (
            <>
              {approval.resumo && <pre className="precisa-comando">{approval.resumo}</pre>}
              {approval.motivo && (
                <p className="precisa-motivo">{t('chat.needs.why', { motivo: approval.motivo })}</p>
              )}
              <div className="precisa-acoes">
                <ApproveButton
                  type="claro"
                  irreversible={approval.irreversivel}
                  disabled={busy === approval.id}
                  onApprove={(how) => decide(approval, 'approved', false, how)}
                />
                <button
                  type="button"
                  className="botao botao-secundario"
                  disabled={busy === approval.id}
                  onClick={() => decide(approval, 'declined')}
                >
                  {t('chat.needs.decline')}
                </button>
                <span className="espaco" />
                {approval.liberavel && !approval.irreversivel && (
                  <button
                    type="button"
                    className="link-botao pequeno discreto"
                    disabled={busy === approval.id}
                    title={t('chat.needs.alwaysAllowHint')}
                    onClick={() => decide(approval, 'approved', true)}
                  >
                    {t('chat.needs.alwaysAllow')}
                  </button>
                )}
              </div>
            </>
          )}
        </section>
      ))}
      {error && (
        <p className="erro-texto pequeno precisa-erro" role="alert">
          <Icon name="falhou" size={13} /> {error}
        </p>
      )}
    </div>
  )
}

function MessageAttachment({ attachment }: { attachment: Extract<Part, { tipo: 'attachment' }> }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const url = api.urlAnexo(ws, attachment.id)
  if (attachment.mime.startsWith('audio/'))
    return (
      <div className="anexo-audio">
        {/* biome-ignore lint/a11y/useMediaCaption: voice message; the message text is the transcript */}
        <audio controls preload="metadata" src={url} />
        <span className="discreto pequeno">
          {attachment.voz
            ? t(attachment.voz.transcrita ? 'chat.attach.voice' : 'chat.attach.voiceNoTranscript', {
                tempo: clock(attachment.voz.duracaoMs),
              })
            : attachment.nome}
        </span>
      </div>
    )
  if (/^image\/(png|jpeg|webp|gif)$/.test(attachment.mime))
    return (
      <a className="anexo-imagem" href={url} target="_blank" rel="noreferrer" title={attachment.nome}>
        <img src={url} alt={attachment.nome} loading="lazy" />
      </a>
    )
  return (
    <a className="anexo-arquivo" href={url} download={attachment.nome}>
      <Icon name="arquivo" size={18} />
      <span className="anexo-nome">{attachment.nome}</span>
      <span className="discreto">{readableSize(attachment.tamanho)}</span>
    </a>
  )
}

export const ATTACHMENT_LIMIT = 10 * 1024 * 1024 - 64 * 1024
