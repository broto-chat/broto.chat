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

export function Separator({ em }: { em: number }) {
  return (
    <div className="separador-data">
      <time dateTime={new Date(em).toISOString()}>{dataSeparator(em)}</time>
    </div>
  )
}

export function StepCard({ itens, aberto: inicial }: { itens: Step[]; aberto: boolean }) {
  const { plural } = useT()
  const [aberto, setOpen] = useState(inicial)
  const done = itens.filter((p) => p.estado === 'feito').length
  const failed = itens.some((p) => p.estado === 'falhou')
  const running = itens.some((p) => p.estado === 'rodando')
  const ms = itens.length > 1 ? (itens.at(-1)?.em ?? 0) - (itens[0]?.em ?? 0) : 0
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
          <Icon
            nome={failed ? 'falhou' : 'feito'}
            tamanho={16}
            className={failed ? 'papel-texto-erro' : ''}
          />
        )}
        <span>
          {running
            ? plural('chat.steps.progress', itens.length, { feitos: done })
            : plural('chat.steps.total', itens.length)}
          {time ? ` · ${time}` : ''}
        </span>
        <Icon nome={aberto ? 'baixo' : 'direita'} tamanho={14} />
      </button>
      {aberto && (
        <ol>
          {itens.map((p, i) => (
            <li key={i} className={`passo-linha passo-${p.estado}`}>
              {p.estado === 'rodando' ? (
                <span className="girando pequeno" />
              ) : (
                <Icon
                  nome={p.estado === 'feito' ? 'ok' : p.estado === 'falhou' ? 'x' : 'cadeado'}
                  tamanho={13}
                />
              )}
              <TextBlock texto={p.texto} />
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

export function FileCard({ parte }: { parte: Extract<Part, { tipo: 'delivery' }> }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const url = api.urlEntrega(ws, parte.entregaId)
  const summary = brokenSummary(parte.resumo) ? '' : parte.resumo
  if (['webm', 'mp4', 'm4v', 'mov'].includes(parte.formato))
    return (
      <figure className="imagem-entregue video-entregue">
        <video src={url} controls preload="metadata">
          <track kind="captions" />
        </video>
        <figcaption>
          <a href={url} download title={t('chat.file.download')}>
            {summary ? `${parte.titulo} · ${summary}` : parte.titulo}
          </a>
        </figcaption>
      </figure>
    )
  if (['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(parte.formato))
    return (
      <figure className="imagem-entregue">
        <a href={url} target="_blank" rel="noreferrer" title={parte.titulo}>
          <img src={url} alt={parte.titulo} loading="lazy" />
        </a>
        <figcaption>{summary ? `${parte.titulo} · ${summary}` : parte.titulo}</figcaption>
      </figure>
    )
  return (
    <div className="cartao-arquivo">
      <span className="arquivo-icone">{parte.formato.toUpperCase()}</span>
      <span className="arquivo-textos">
        <span className="arquivo-nome">{parte.titulo}</span>
        <span className="arquivo-sub">{summary || t('chat.file.delivered')}</span>
      </span>
      <a
        className="link-botao"
        href={url}
        download
        aria-label={t('chat.file.downloadNamed', { titulo: parte.titulo })}
      >
        {t('chat.file.download')}
      </a>
      <a
        className="botao botao-secundario botao-p"
        href={url}
        target="_blank"
        rel="noreferrer"
        aria-label={t('chat.file.openNamed', { titulo: parte.titulo })}
      >
        {t('chat.file.open')}
      </a>
    </div>
  )
}

export function AvatarAuthor({
  tipo,
  id,
  tamanho = 30,
}: {
  tipo: Msg['autorTipo']
  id: string | null
  tamanho?: number
}) {
  const agent = useAppState((e) =>
    tipo === 'agent' ? e.painel?.agentes.find((a) => a.id === id) : undefined,
  )
  const person = useAppState((e) =>
    tipo === 'person' ? e.painel?.membros.find((m) => m.id === id) : undefined,
  )
  if (agent)
    return (
      <Broto
        cor={agent.cor}
        estado={agent.estado}
        expressao={agent.expressao}
        agenteId={agent.id}
        tamanho={tamanho}
      />
    )
  return (
    <span className="avatar-pessoa" style={{ width: tamanho, height: tamanho, fontSize: tamanho * 0.36 }}>
      {tipo === 'system' ? (
        <Icon nome="ia" tamanho={tamanho * 0.5} />
      ) : tipo === 'integration' ? (
        <Icon nome="tomada" tamanho={tamanho * 0.5} />
      ) : (
        initial(person?.nome ?? '?')
      )}
    </span>
  )
}

export function ChatBubble({
  m,
  aprovacoes,
  canal,
  agrupada,
  comoFizAberto,
  abreThread,
  edita,
  aoEditar,
  refaz,
  viraRegra,
  link,
}: {
  m: Msg
  aprovacoes: Approval[]
  canal: boolean
  agrupada: boolean
  comoFizAberto: boolean
  abreThread?: ((id: string) => void) | undefined
  edita?: ((id: string, text: string) => Promise<unknown>) | undefined
  aoEditar?: (() => void) | undefined
  refaz?: (() => void) | undefined
  viraRegra?: ((text: string) => void) | undefined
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
  const showAuthor = canal && !my && !agrupada
  const nameColor = agent && agent.cor in brotoColor ? `var(--nome-${agent.cor})` : undefined

  const steps = m.partes.filter((p) => p.tipo === 'steps')
  const inside: ReactNode[] = []
  const attached: ReactNode[] = []
  const outside: ReactNode[] = []
  const unanswered = m.partes.find((p) => p.tipo === 'unanswered')
  const text = (unanswered && !unanswered.cut) || isWaiting(m) ? '' : m.texto
  m.partes.forEach((p, i) => {
    if (p.tipo === 'delivery') attached.push(<FileCard key={i} parte={p} />)
    else if (p.tipo === 'memory') inside.push(<MemoryCard key={i} parte={p} agenteId={m.autorId ?? ''} />)
    else if (p.tipo === 'page') inside.push(<PageCard key={i} parte={p} />)
    else if (p.tipo === 'delegation') inside.push(<DelegationCard key={i} delegacaoId={p.delegacaoId} />)
    else if (p.tipo === 'speech') inside.push(<SpeechCard key={i} parte={p} />)
    else if (p.tipo === 'change') inside.push(<ChangeCard key={i} parte={p} />)
    else if (p.tipo === 'proposal') inside.push(<ProposalCard key={i} id={p.propostaId} />)
    else if (p.tipo === 'error' && !unanswered) inside.push(<AccountError key={i} part={p} compacto />)
    else if (p.tipo === 'choices') outside.push(<ChoiceCard key={i} mensagemId={m.id} parte={p} />)
    else if (p.tipo === 'poll') outside.push(<PollCard key={i} mensagemId={m.id} parte={p} />)
    else if (p.tipo === 'attachment') attached.push(<MessageAttachment key={i} anexo={p} />)
    else if (p.tipo === 'approval') {
      const approval = aprovacoes.find((a) => a.id === p.aprovacaoId)
      if (approval && approval.estado !== 'pending') outside.push(<CartaoAprovacao key={i} ap={approval} />)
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
        <TextBlock texto={m.texto} />
      </div>
    )

  return (
    <article
      className={`msg ${my ? 'msg-minha' : 'msg-outra'} ${agrupada ? 'agrupada' : ''} ${canal ? 'no-canal' : ''}`}
    >
      {!my && (canal || agent) && (
        <span className="msg-avatar">
          {!agrupada && <AvatarAuthor tipo={m.autorTipo} id={m.autorId} tamanho={28} />}
        </span>
      )}
      <div className="msg-coluna">
        {showAuthor && (
          <span className="msg-nome" style={nameColor ? { color: nameColor } : undefined}>
            {name}
            {m.autorTipo === 'integration' && <span className="chip-mcp">{t('chat.msg.app')}</span>}
          </span>
        )}
        {canal && my && !agrupada && null}
        {steps.map((p, i) =>
          p.tipo === 'steps' ? (
            <StepCard key={`p${i}`} itens={p.itens} aberto={comoFizAberto || Boolean(unanswered)} />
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
                <TextBlock texto={p.text} nomes={bubbleNames} />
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
        {abreThread && m.respostas ? (
          <button type="button" className="msg-respostas" onClick={() => abreThread(m.id)}>
            <Icon nome="conversa" tamanho={13} /> {plural('chat.msg.replies', m.respostas)}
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
          <Icon nome={palette ? 'x' : 'estrela'} tamanho={14} />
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
            <Icon nome={copied ? 'ok' : 'copiar'} tamanho={14} />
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
            <Icon nome={copiedLink ? 'ok' : 'link'} tamanho={14} />
          </button>
        )}
        {abreThread && (
          <button
            type="button"
            aria-label={t('chat.msg.replyInThread')}
            title={t('chat.msg.replyInThread')}
            onClick={() => abreThread(m.id)}
          >
            <Icon nome="conversa" tamanho={14} />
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
            <Icon nome="lapis" tamanho={14} />
          </button>
        )}
        {my && viraRegra && m.texto.trim() && (
          <button
            type="button"
            aria-label={t('chat.msg.makeRule')}
            title={t('chat.msg.makeRuleHint')}
            onClick={() => viraRegra(m.texto)}
          >
            <Icon nome="escudo" tamanho={14} />
          </button>
        )}
        {refaz && (
          <button type="button" aria-label={t('chat.msg.redo')} title={t('chat.msg.redo')} onClick={refaz}>
            <Icon nome="reiniciar" tamanho={14} />
          </button>
        )}
      </div>
    </article>
  )
}

export function NeedsFromYou({ aprovacoes }: { aprovacoes: Approval[] }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const agents = useAppState((e) => e.painel?.agentes) ?? []
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const panel = useAppState((e) => e.painel)
  const eu = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  useRememberPending(aprovacoes, rememberPending)
  if (!aprovacoes.length) return null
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
      {aprovacoes.map((approval, n) => (
        <section key={approval.id} className="cartao-precisa" aria-label={t('chat.needs.label')}>
          <header className="precisa-topo">
            <span className="precisa-ponto" aria-hidden="true" />
            <strong>{t('chat.needs.label')}</strong>
            {aprovacoes.length > 1 && (
              <span>{t('chat.needs.position', { i: n + 1, n: aprovacoes.length })}</span>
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
              <Icon nome="cadeado" tamanho={12} /> {t('chat.needs.decidedBy', { quem: decideWho(approval) })}
            </p>
          ) : approval.ferramenta === 'vault_request' ? (
            <FormSecret aprovacao={approval} />
          ) : approval.ferramenta === 'ask' ? (
            <FormQuestion aprovacao={approval} />
          ) : approval.ferramenta === 'ask_help_on_screen' ? (
            <FormScreenHelp aprovacao={approval} />
          ) : (
            <>
              {approval.resumo && <pre className="precisa-comando">{approval.resumo}</pre>}
              {approval.motivo && (
                <p className="precisa-motivo">{t('chat.needs.why', { motivo: approval.motivo })}</p>
              )}
              <div className="precisa-acoes">
                <ApproveButton
                  tipo="claro"
                  irreversivel={approval.irreversivel}
                  disabled={busy === approval.id}
                  onAprova={(how) => decide(approval, 'approved', false, how)}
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
          <Icon nome="falhou" tamanho={13} /> {error}
        </p>
      )}
    </div>
  )
}

function MessageAttachment({ anexo }: { anexo: Extract<Part, { tipo: 'attachment' }> }) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const url = api.urlAnexo(ws, anexo.id)
  if (anexo.mime.startsWith('audio/'))
    return (
      <div className="anexo-audio">
        {/* biome-ignore lint/a11y/useMediaCaption: voice message; the message text is the transcript */}
        <audio controls preload="metadata" src={url} />
        <span className="discreto pequeno">
          {anexo.voz
            ? t(anexo.voz.transcrita ? 'chat.attach.voice' : 'chat.attach.voiceNoTranscript', {
                tempo: clock(anexo.voz.duracaoMs),
              })
            : anexo.nome}
        </span>
      </div>
    )
  if (/^image\/(png|jpeg|webp|gif)$/.test(anexo.mime))
    return (
      <a className="anexo-imagem" href={url} target="_blank" rel="noreferrer" title={anexo.nome}>
        <img src={url} alt={anexo.nome} loading="lazy" />
      </a>
    )
  return (
    <a className="anexo-arquivo" href={url} download={anexo.nome}>
      <Icon nome="arquivo" tamanho={18} />
      <span className="anexo-nome">{anexo.nome}</span>
      <span className="discreto">{readableSize(anexo.tamanho)}</span>
    </a>
  )
}

export const ATTACHMENT_LIMIT = 10 * 1024 * 1024 - 64 * 1024
