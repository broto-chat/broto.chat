import type { Agent, Approval, Message as Msg, Step } from '@broto/types'
import { type KeyboardEvent, useRef, useState } from 'react'
import { recarrega, useEstado } from '../cliente/store'
import { useAvisoDeDigitacao } from '../ganchos/digitacao'
import { useAlturaDoTexto } from '../ganchos/dom'
import { Broto } from '../primitivas/Broto'
import { horaMensagem, iniciais } from '../primitivas/base'
import { Icone, type NomeIcone } from '../primitivas/Icone'
import {
  CartaoAprovacao,
  CartaoEntrega,
  CartaoFala,
  CartaoMemoria,
  CartaoMudanca,
  CartaoPagina,
} from './Cartoes'
import { CartaoDelegacao } from './Delegacao'
import { ErroConta } from './ErroConta'
import { CartaoProposta } from './Gestao'
import { t, useT } from './i18n'
import { nomeDoModelo } from './Modelo'
import { Texto } from './Texto'

export const atualiza = () => recarrega().catch(() => {})

export const RISCO: Record<Approval['risco'], string> = {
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

export function Passos({ itens, aberto: inicial }: { itens: Step[]; aberto: boolean }) {
  const { plural } = useT()
  const [aberto, setAberto] = useState(inicial)
  const icone: Record<Step['estado'], NomeIcone> = {
    feito: 'ok',
    rodando: 'relogio',
    falhou: 'x',
    esperando: 'cadeado',
  }
  return (
    <div className="passos">
      <button
        type="button"
        className="passos-botao"
        aria-expanded={aberto}
        onClick={() => setAberto((v) => !v)}
      >
        {plural('common.pieces.steps', itens.length)}{' '}
        <Icone nome={aberto ? 'baixo' : 'direita'} tamanho={13} />
      </button>
      {aberto && (
        <ol>
          {itens.map((p, i) => (
            <li key={i} className={`passo passo-${p.estado}`}>
              <Icone nome={icone[p.estado]} tamanho={14} />
              <Texto texto={p.texto} />
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

export function Autor({
  tipo,
  id,
  tamanho = 34,
}: {
  tipo: Msg['autorTipo']
  id: string | null
  tamanho?: number
}) {
  const { t } = useT()
  const agente = useEstado((e) => (tipo === 'agent' ? e.painel?.agentes.find((a) => a.id === id) : undefined))
  const pessoa = useEstado((e) =>
    tipo === 'person' ? e.painel?.membros.find((m) => m.id === id) : undefined,
  )
  if (agente)
    return (
      <Broto
        cor={agente.cor}
        estado={agente.estado}
        expressao={agente.expressao}
        agenteId={agente.id}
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
      {iniciais(pessoa?.nome ?? '?')}
    </span>
  )
}

export function nomeDoAutor(
  m: Msg,
  agentes: Agent[],
  membros: { id: string; nome: string }[],
  integracoes: { id: string; nome: string }[] = [],
) {
  if (m.autorTipo === 'agent')
    return agentes.find((a) => a.id === m.autorId)?.nome ?? t('common.pieces.agent')
  if (m.autorTipo === 'person')
    return membros.find((p) => p.id === m.autorId)?.nome ?? t('common.pieces.person')
  if (m.autorTipo === 'integration')
    return integracoes.find((p) => p.id === m.autorId)?.nome ?? t('common.pieces.app')
  return 'broto.chat'
}

export function Mensagem({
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
  const painel = useEstado((e) => e.painel)
  const conta = useEstado((e) => e.conta)
  if (!painel) return null
  const nome = nomeDoAutor(m, painel.agentes, painel.membros, painel.integracoes)
  const eu = conta?.pessoa?.nome.split(' ')[0]?.toLowerCase()
  return (
    <article className={`mensagem ${agrupada ? 'agrupada' : ''}`}>
      <div className="mensagem-avatar">{!agrupada && <Autor tipo={m.autorTipo} id={m.autorId} />}</div>
      <div className="mensagem-corpo">
        {!agrupada && (
          <header>
            <span className="autor">{nome}</span>
            <time dateTime={new Date(m.criadoEm).toISOString()}>{horaMensagem(m.criadoEm)}</time>
          </header>
        )}
        {m.texto && <Texto texto={m.texto} nomes={eu ? [eu] : []} />}
        {m.partes.map((p, i) => {
          if (p.tipo === 'steps') return <Passos key={i} itens={p.itens} aberto={comoFizAberto} />
          if (p.tipo === 'delivery') return <CartaoEntrega key={i} parte={p} />
          if (p.tipo === 'approval') {
            const ap = aprovacoes.find((a) => a.id === p.aprovacaoId)
            return ap ? <CartaoAprovacao key={i} aprovacao={ap} /> : null
          }
          if (p.tipo === 'change') return <CartaoMudanca key={i} parte={p} />
          if (p.tipo === 'proposal') return <CartaoProposta key={i} id={p.propostaId} />
          if (p.tipo === 'memory') return <CartaoMemoria key={i} parte={p} />
          if (p.tipo === 'page') return <CartaoPagina key={i} parte={p} />
          if (p.tipo === 'delegation') return <CartaoDelegacao key={i} delegacaoId={p.delegacaoId} />
          if (p.tipo === 'speech') return <CartaoFala key={i} parte={p} />
          if (p.tipo === 'error') return <ErroConta key={i} texto={p.texto} codigo={p.codigo} />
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
  onDigitando?: (sim: boolean) => void
}) {
  const { t } = useT()
  const agentes = useEstado((e) => e.painel?.agentes)
  const habilidades = useEstado((e) => e.painel?.habilidades)
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  const ref = useRef<HTMLTextAreaElement>(null)
  const mencao = texto.match(/@([\p{L}\d_-]*)$/u)?.[1]
  const sugestoes =
    mencao !== undefined
      ? (agentes ?? []).filter((a) => a.nome.toLowerCase().startsWith(mencao.toLowerCase())).slice(0, 5)
      : []
  const barra = texto.match(/^\/([a-z0-9-]*)$/)?.[1]
  const skills =
    barra !== undefined
      ? (habilidades ?? [])
          .filter((h) => (!h.agenteId || h.agenteId === agente?.id) && h.nome.startsWith(barra))
          .slice(0, 6)
      : []

  useAvisoDeDigitacao(texto, onDigitando)

  useAlturaDoTexto(ref, texto, 220)

  const manda = async () => {
    const msg = texto.trim()
    if (!msg || enviando) return
    setEnviando(true)
    setErro('')
    try {
      await envia(msg)
      setTexto('')
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setEnviando(false)
      ref.current?.focus()
    }
  }
  const tecla = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      if (sugestoes[0]) setTexto(texto.replace(/@[\p{L}\d_-]*$/u, `@${sugestoes[0].nome} `))
      else if (skills[0] && texto !== `/${skills[0].nome}`) setTexto(`/${skills[0].nome} `)
      else manda()
    }
  }
  return (
    <div className="composer">
      {sugestoes.length > 0 && (
        <ul className="sugestoes">
          {sugestoes.map((a) => (
            <li key={a.id}>
              <button type="button" onClick={() => setTexto(texto.replace(/@[\p{L}\d_-]*$/u, `@${a.nome} `))}>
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
              <button type="button" onClick={() => setTexto(`/${h.nome} `)}>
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
        value={texto}
        onChange={(e) => setTexto(e.target.value)}
        onKeyDown={tecla}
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
            setTexto((atual) => `${atual}${atual && !atual.endsWith(' ') ? ' ' : ''}@`)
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
            setTexto('/')
            ref.current?.focus()
          }}
        >
          <Icone nome="raio" tamanho={17} />
        </button>
        {agente && (
          <span className="chip-modelo" title={t('common.pieces.agentModel')}>
            <Icone nome="ia" tamanho={13} />
            {nomeDoModelo(agente.provedor, agente.modelo)}
          </span>
        )}
        <span className="espaco" />
        {erro && <span className="erro-texto">{erro}</span>}
        <button
          type="button"
          className="enviar"
          aria-label={t('common.pieces.send')}
          disabled={!texto.trim() || enviando}
          onClick={manda}
        >
          <Icone nome="enviar" tamanho={17} />
        </button>
      </div>
    </div>
  )
}
