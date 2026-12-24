import type { Agent, Approval, Message as Msg, Step } from '@broto/types'
import { type KeyboardEvent, useRef, useState } from 'react'
import { reload, useEstado } from '../cliente/store'
import { useAvisoDeDigitacao } from '../ganchos/digitacao'
import { useAlturaDoTexto } from '../ganchos/dom'
import { Broto } from '../primitivas/Broto'
import { horaMensagem, iniciais } from '../primitivas/base'
import { Icone } from '../primitivas/Icone'
import { AccountError } from './AccountError'
import { ApprovalCard, ChangeCard, DeliveryCard, MemoryCard, PageCard, SpeechCard } from './Cards'
import { DelegationCard } from './Delegation'
import { t, useT } from './i18n'
import { ProposalCard } from './Management'
import { modelName } from './Model'
import { Texto } from './TextBlock'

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

export function Steps({ itens, aberto: initial }: { itens: Step[]; aberto: boolean }) {
  const { plural } = useT()
  const [open, setOpen] = useState(initial)
  const icon = { feito: 'ok', rodando: 'relogio', falhou: 'x', esperando: 'cadeado' }
  return (
    <div className="passos">
      <button type="button" className="passos-botao" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {plural('common.pieces.steps', itens.length)} <Icone nome={open ? 'baixo' : 'direita'} tamanho={13} />
      </button>
      {open && (
        <ol>
          {itens.map((p, i) => (
            <li key={i} className={`passo passo-${p.estado}`}>
              <Icone nome={icon[p.estado]} tamanho={14} />
              <Texto texto={p.texto} />
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

export function Author({
  tipo,
  id,
  tamanho = 34,
}: {
  tipo: Msg['autorTipo']
  id: string | null
  tamanho?: number
}) {
  const { t } = useT()
  const agent = useEstado((e) => (tipo === 'agent' ? e.painel?.agentes.find((a) => a.id === id) : undefined))
  const person = useEstado((e) =>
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
  if (tipo === 'integration')
    return (
      <span
        className="avatar-pessoa avatar-app"
        style={{ width: tamanho, height: tamanho }}
        title={t('common.pieces.outsideApp')}
      >
        <Icone nome="tomada" tamanho={tamanho * 0.5} />
      </span>
    )
  return (
    <span className="avatar-pessoa" style={{ width: tamanho, height: tamanho }}>
      {iniciais(person?.nome ?? '?')}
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
  aprovacoes,
  abreThread,
  comoFizAberto,
  agrupada,
}: {
  m: Msg
  aprovacoes: Approval[]
  abreThread?: (id: string) => void
  comoFizAberto: boolean
  agrupada?: boolean
}) {
  const { plural } = useT()
  const panel = useEstado((e) => e.painel)
  const account = useEstado((e) => e.conta)
  if (!panel) return null
  const nome = authorName(m, panel.agentes, panel.membros, panel.integracoes)
  const eu = account?.pessoa?.nome.split(' ')[0]?.toLowerCase()
  return (
    <article className={`mensagem ${agrupada ? 'agrupada' : ''}`}>
      <div className="mensagem-avatar">{!agrupada && <Author tipo={m.autorTipo} id={m.autorId} />}</div>
      <div className="mensagem-corpo">
        {!agrupada && (
          <header>
            <span className="autor">{nome}</span>
            <time dateTime={new Date(m.criadoEm).toISOString()}>{horaMensagem(m.criadoEm)}</time>
          </header>
        )}
        {m.texto && <Texto texto={m.texto} nomes={eu ? [eu] : []} />}
        {m.partes.map((p, i) => {
          if (p.tipo === 'steps') return <Steps key={i} itens={p.itens} aberto={comoFizAberto} />
          if (p.tipo === 'delivery') return <DeliveryCard key={i} parte={p} />
          if (p.tipo === 'approval') {
            const approval = aprovacoes.find((a) => a.id === p.aprovacaoId)
            return approval ? <ApprovalCard key={i} aprovacao={approval} /> : null
          }
          if (p.tipo === 'change') return <ChangeCard key={i} parte={p} />
          if (p.tipo === 'proposal') return <ProposalCard key={i} id={p.propostaId} />
          if (p.tipo === 'memory') return <MemoryCard key={i} parte={p} />
          if (p.tipo === 'page') return <PageCard key={i} parte={p} />
          if (p.tipo === 'delegation') return <DelegationCard key={i} delegacaoId={p.delegacaoId} />
          if (p.tipo === 'speech') return <SpeechCard key={i} parte={p} />
          if (p.tipo === 'error') return <AccountError key={i} texto={p.texto} codigo={p.codigo} />
          return null
        })}
        {abreThread && m.respostas ? (
          <button type="button" className="botao-thread" onClick={() => abreThread(m.id)}>
            {plural('common.pieces.replies', m.respostas)}
          </button>
        ) : null}
      </div>
      {abreThread && (
        <div className="mensagem-acoes">
          <button
            type="button"
            aria-label={t('common.pieces.replyThread')}
            title={t('common.pieces.replyThread')}
            onClick={() => abreThread(m.id)}
          >
            <Icone nome="conversa" tamanho={15} />
          </button>
        </div>
      )}
    </article>
  )
}

export function Composer({
  para,
  envia,
  agente,
  placeholder,
  onDigitando,
}: {
  para: string
  envia: (t: string) => Promise<void>
  agente?: Agent | null
  placeholder?: string
  onDigitando?: (yes: boolean) => void
}) {
  const { t } = useT()
  const agents = useEstado((e) => e.painel?.agentes)
  const habilidades = useEstado((e) => e.painel?.habilidades)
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
          .filter((h) => (!h.agenteId || h.agenteId === agente?.id) && h.nome.startsWith(bar))
          .slice(0, 6)
      : []

  useAvisoDeDigitacao(text, onDigitando)

  useAlturaDoTexto(ref, text, 220)

  const send = async () => {
    const msg = text.trim()
    if (!msg || sending) return
    setSending(true)
    setError('')
    try {
      await envia(msg)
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
                <Broto cor={a.cor} agenteId={a.id} estado={a.estado} expressao={a.expressao} tamanho={20} />{' '}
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
                  <Icone nome="raio" tamanho={13} />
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
        placeholder={placeholder ?? t('common.pieces.messageTo', { name: para })}
        aria-label={t('common.pieces.messageTo', { name: para })}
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
          <Icone nome="agente" tamanho={17} />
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
          <Icone nome="raio" tamanho={17} />
        </button>
        {agente && (
          <span className="chip-modelo" title={t('common.pieces.agentModel')}>
            <Icone nome="ia" tamanho={13} />
            {modelName(agente.provedor, agente.modelo)}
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
          <Icone nome="enviar" tamanho={17} />
        </button>
      </div>
    </div>
  )
}
