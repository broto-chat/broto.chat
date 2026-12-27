import type { Agent, Approval, Message as Msg, Step } from '@broto/types'
import { isWaiting } from '@broto/types'
import { type KeyboardEvent, useRef, useState } from 'react'
import { reload, useAppState } from '../client/store'
import { useTextHeight } from '../hooks/dom'
import { useTypingNotice } from '../hooks/typing'
import { Broto } from '../primitives/Broto'
import { initial, messageHour } from '../primitives/base'
import { Icon } from '../primitives/Icon'
import { AccountError } from './AccountError'
import { ApprovalCard, ChangeCard, DeliveryCard, MemoryCard, PageCard, SpeechCard } from './Cards'
import { DelegationCard } from './Delegation'
import { t, useT } from './i18n'
import { ProposalCard } from './Management'
import { modelName } from './Model'
import { TextBlock } from './TextBlock'

export const update = () => reload().catch(() => {})

export const RISK: Record<Approval['risco'], string> = {
  get low() {
    return t('common.pieces.asksApproval')
  },
  get medium() {
    return t('common.pieces.asksApproval')
  },
  get high() {
    return t('common.pieces.risky')
  },
}

export function Steps({ items, open: initial }: { items: Step[]; open: boolean }) {
  const { plural } = useT()
  const [open, setOpen] = useState(initial)
  const icon = { feito: 'ok', rodando: 'relogio', falhou: 'x', esperando: 'cadeado' }
  return (
    <div className="passos">
      <button type="button" className="passos-botao" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {plural('common.pieces.steps', items.length)} <Icon name={open ? 'baixo' : 'direita'} size={13} />
      </button>
      {open && (
        <ol>
          {items.map((p, i) => (
            <li key={i} className={`passo passo-${p.estado}`}>
              <Icon name={icon[p.estado]} size={14} />
              <TextBlock text={p.texto} />
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

export function Author({
  type,
  id,
  size = 34,
}: {
  type: Msg['autorTipo']
  id: string | null
  size?: number
}) {
  const { t } = useT()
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
  if (type === 'integration')
    return (
      <span
        className="avatar-pessoa avatar-app"
        style={{ width: size, height: size }}
        title={t('common.pieces.outsideApp')}
      >
        <Icon name="tomada" size={size * 0.5} />
      </span>
    )
  return (
    <span className="avatar-pessoa" style={{ width: size, height: size }}>
      {initial(person?.nome ?? '?')}
    </span>
  )
}

export function authorName(
  m: Msg,
  agents: Agent[],
  members: { id: string; nome: string }[],
  integrations: { id: string; nome: string }[] = [],
) {
  if (m.autorTipo === 'agent') return agents.find((a) => a.id === m.autorId)?.nome ?? t('common.pieces.agent')
  if (m.autorTipo === 'person')
    return members.find((p) => p.id === m.autorId)?.nome ?? t('common.pieces.person')
  if (m.autorTipo === 'integration')
    return integrations.find((p) => p.id === m.autorId)?.nome ?? t('common.pieces.app')
  return 'broto.chat'
}

export function Message({
  m,
  approvals,
  onOpenThread,
  comoFizAberto,
  grouped,
}: {
  m: Msg
  approvals: Approval[]
  onOpenThread?: (id: string) => void
  comoFizAberto: boolean
  grouped?: boolean
}) {
  const { plural } = useT()
  const panel = useAppState((e) => e.painel)
  const account = useAppState((e) => e.conta)
  if (!panel) return null
  const nome = authorName(m, panel.agentes, panel.membros, panel.integracoes)
  const eu = account?.pessoa?.nome.split(' ')[0]?.toLowerCase()
  return (
    <article className={`mensagem ${grouped ? 'agrupada' : ''}`}>
      <div className="mensagem-avatar">{!grouped && <Author type={m.autorTipo} id={m.autorId} />}</div>
      <div className="mensagem-corpo">
        {!grouped && (
          <header>
            <span className="autor">{nome}</span>
            <time dateTime={new Date(m.criadoEm).toISOString()}>{messageHour(m.criadoEm)}</time>
          </header>
        )}
        {m.texto && !isWaiting(m) && <TextBlock text={m.texto} names={eu ? [eu] : []} />}
        {m.partes.map((p, i) => {
          if (p.tipo === 'steps') return <Steps key={i} items={p.itens} open={comoFizAberto} />
          if (p.tipo === 'delivery') return <DeliveryCard key={i} part={p} />
          if (p.tipo === 'approval') {
            const approval = approvals.find((a) => a.id === p.aprovacaoId)
            return approval ? <ApprovalCard key={i} approval={approval} /> : null
          }
          if (p.tipo === 'change') return <ChangeCard key={i} part={p} />
          if (p.tipo === 'proposal') return <ProposalCard key={i} id={p.propostaId} />
          if (p.tipo === 'memory') return <MemoryCard key={i} part={p} agentId={m.autorId ?? ''} />
          if (p.tipo === 'page') return <PageCard key={i} part={p} />
          if (p.tipo === 'delegation') return <DelegationCard key={i} delegationId={p.delegacaoId} />
          if (p.tipo === 'speech') return <SpeechCard key={i} part={p} />
          if (p.tipo === 'error') return <AccountError key={i} part={p} />
          return null
        })}
        {onOpenThread && m.respostas ? (
          <button type="button" className="botao-thread" onClick={() => onOpenThread(m.id)}>
            {plural('common.pieces.replies', m.respostas)}
          </button>
        ) : null}
      </div>
      {onOpenThread && (
        <div className="mensagem-acoes">
          <button
            type="button"
            aria-label={t('common.pieces.replyThread')}
            title={t('common.pieces.replyThread')}
            onClick={() => onOpenThread(m.id)}
          >
            <Icon name="conversa" size={15} />
          </button>
        </div>
      )}
    </article>
  )
}

export function Composer({
  to,
  onSend,
  agent,
  placeholder,
  onTyping,
}: {
  to: string
  onSend: (t: string) => Promise<void>
  agent?: Agent | null
  placeholder?: string
  onTyping?: (yes: boolean) => void
}) {
  const { t } = useT()
  const agents = useAppState((e) => e.painel?.agentes)
  const habilidades = useAppState((e) => e.painel?.habilidades)
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState('')
  const ref = useRef<HTMLTextAreaElement>(null)
  const mention = text.match(/@([\p{L}\d_-]*)$/u)?.[1]
  const suggestions =
    mention !== undefined
      ? (agents ?? []).filter((a) => a.nome.toLowerCase().startsWith(mention.toLowerCase())).slice(0, 5)
      : []
  const bar = text.match(/^\/([a-z0-9-]*)$/)?.[1]
  const skills =
    bar !== undefined
      ? (habilidades ?? [])
          .filter((h) => (!h.agenteId || h.agenteId === agent?.id) && h.nome.startsWith(bar))
          .slice(0, 6)
      : []

  useTypingNotice(text, onTyping)

  useTextHeight(ref, text, 220)

  const send = async () => {
    const msg = text.trim()
    if (!msg || sending) return
    setSending(true)
    setError('')
    try {
      await onSend(msg)
      setText('')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setSending(false)
      ref.current?.focus()
    }
  }
  const key = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      if (suggestions[0]) setText(text.replace(/@[\p{L}\d_-]*$/u, `@${suggestions[0].nome} `))
      else if (skills[0] && text !== `/${skills[0].nome}`) setText(`/${skills[0].nome} `)
      else send()
    }
  }
  return (
    <div className="composer">
      {suggestions.length > 0 && (
        <ul className="sugestoes">
          {suggestions.map((a) => (
            <li key={a.id}>
              <button type="button" onClick={() => setText(text.replace(/@[\p{L}\d_-]*$/u, `@${a.nome} `))}>
                <Broto color={a.cor} agentId={a.id} state={a.estado} expression={a.expressao} size={20} />{' '}
                {a.nome} <span className="discreto">{a.funcao}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {skills.length > 0 && (
        <ul className="sugestoes">
          {skills.map((h) => (
            <li key={h.id}>
              <button type="button" onClick={() => setText(`/${h.nome} `)}>
                <span className="habilidade-icone pequeno">
                  <Icon name="raio" size={13} />
                </span>
                <code>/{h.nome}</code> <span className="discreto">{h.titulo}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <textarea
        ref={ref}
        rows={1}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={key}
        placeholder={placeholder ?? t('common.pieces.messageTo', { name: to })}
        aria-label={t('common.pieces.messageTo', { name: to })}
      />
      <div className="composer-barra">
        <button
          type="button"
          className="botao-icone"
          aria-label={t('common.pieces.callAgent')}
          title={t('common.pieces.callAgentKey')}
          onClick={() => {
            setText((current) => `${current}${current && !current.endsWith(' ') ? ' ' : ''}@`)
            ref.current?.focus()
          }}
        >
          <Icon name="agente" size={17} />
        </button>
        <button
          type="button"
          className="botao-icone"
          aria-label={t('common.pieces.useSkill')}
          title={t('common.pieces.useSkillKey')}
          onClick={() => {
            setText('/')
            ref.current?.focus()
          }}
        >
          <Icon name="raio" size={17} />
        </button>
        {agent && (
          <span className="chip-modelo" title={t('common.pieces.agentModel')}>
            <Icon name="ia" size={13} />
            {modelName(agent.provedor, agent.modelo)}
          </span>
        )}
        <span className="espaco" />
        {error && <span className="erro-texto">{error}</span>}
        <button
          type="button"
          className="enviar"
          aria-label={t('common.pieces.send')}
          disabled={!text.trim() || sending}
          onClick={send}
        >
          <Icon name="enviar" size={17} />
        </button>
      </div>
    </div>
  )
}
