import type { Approval, InboxItem, Message } from '@broto/types'
import { useRef, useState } from 'react'
import { api } from '../../client/api'
import { useAppState } from '../../client/store'
import { FormQuestion } from '../../common/Cards'
import { DictateButton } from '../../common/DictateButton'
import { useT } from '../../common/i18n'
import { ProposalCard } from '../../common/Management'
import { InboxAction } from '../../common/OtherPlaceQuestions'
import { FormScreenHelp } from '../../common/ScreenHelp'
import { TextBlock } from '../../common/TextBlock'
import { useLoad } from '../../hooks/load'
import { Broto } from '../../primitives/Broto'
import { initial } from '../../primitives/base'
import { Icon } from '../../primitives/Icon'
import { Approve } from './Inbox'
import type { GroupedItem } from './inboxGroup'
import { approvalOf, phrase } from './items'
import { ProblemActions } from './ProblemActions'
import { sendReply } from './sendReply'
import { has } from './teamPackage'

interface PreviewProps {
  item: GroupedItem
  selecionando: boolean
  onOpen: () => void
  onArchive: () => void
}

export function Preview(props: PreviewProps) {
  return <ItemPreview key={props.item.chave} {...props} />
}

function ItemPreview({ item, selecionando, onOpen, onArchive }: PreviewProps) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const agents = useAppState((e) => e.painel?.agentes) ?? []
  const approvals = useAppState((e) => e.painel?.aprovacoes) ?? []
  const agentEntry = agents.find((a) => a.id === item.agenteId)
  const a = item.alvo
  const approval = approvalOf(item, approvals)
  const conversationId = a.tela === 'conversa' ? a.conversaId : (approval?.conversaId ?? null)
  const threadId = a.tela === 'conversa' ? (a.threadId ?? null) : null
  const labelOpen =
    a.tela === 'conversa' || a.tela === 'aprovar'
      ? t('inbox.preview.seeInChat')
      : a.tela === 'tarefa'
        ? t('inbox.preview.openTask')
        : a.tela === 'entrega'
          ? t('inbox.preview.openFile')
          : t('inbox.preview.openPage')
  return (
    <section className="cxa-previa" aria-label={t('inbox.preview.label')}>
      <header className="cxa-previa-topo">
        {agentEntry ? (
          <Broto
            color={agentEntry.cor}
            state={agentEntry.estado}
            expression={agentEntry.expressao}
            agentId={agentEntry.id}
            size={44}
          />
        ) : (
          <span className="avatar-pessoa">{initial(item.autor)}</span>
        )}
        <div className="cxa-previa-quem">
          <strong>
            {item.autor}
            {agentEntry?.funcao && <span> · {agentEntry.funcao}</span>}
          </strong>
          <span className={item.pendente ? 'pede' : ''}>
            {phrase(item, approval)} · {has(item.em)}
          </span>
        </div>
        {!item.pendente && (
          <button type="button" className="cxa-botao fantasma" onClick={onArchive}>
            {t('inbox.archive')}
          </button>
        )}
        <button type="button" className="cxa-botao contorno" onClick={onOpen}>
          {labelOpen}
          <Icon name="seta" size={14} />
        </button>
      </header>
      {item.tipo === 'proposta' ? (
        <ProposalCard id={item.chave.slice(3)} />
      ) : (
        <div className={`cxa-cartao ${item.pendente ? 'pede' : ''}`}>
          <h2>{item.titulo}</h2>
          {approval ? (
            <>
              {approval.resumo && <pre className="cxa-codigo">{approval.resumo}</pre>}
              {approval.motivo && (
                <div className="cxa-motivo">
                  <span>
                    {t('inbox.preview.why', { nome: item.autor })}
                    <span className={`cxa-risco ${approval.risco}`}>{t(`inbox.risk.${approval.risco}`)}</span>
                  </span>
                  <p>{approval.motivo}</p>
                </div>
              )}
              {approval.ferramenta === 'ask' ? (
                <FormQuestion approval={approval} />
              ) : approval.ferramenta === 'ask_help_on_screen' ? (
                <FormScreenHelp approval={approval} />
              ) : (
                <Decision request={approval} />
              )}
            </>
          ) : (
            <>
              {item.texto && item.texto !== item.titulo && (
                <div className="cxa-corpo-texto">
                  <TextBlock text={item.texto} />
                </div>
              )}
              {item.acao && <InboxAction action={item.acao} />}
              <ProblemActions item={item} />
              {a.tela === 'entrega' && (
                <a
                  className="cxa-botao contorno cxa-arquivo"
                  href={api.urlEntrega(ws, a.entregaId)}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Icon name="arquivo" size={15} /> {t('inbox.preview.viewFile')}
                </a>
              )}
            </>
          )}
        </div>
      )}
      {conversationId && <WhereFrom conversationId={conversationId} threadId={threadId} item={item} />}
      <div className="cxa-previa-pe">
        {conversationId && (
          <Reply conversationId={conversationId} threadId={threadId} name={agentEntry?.nome ?? item.autor} />
        )}
        <p className="cxa-teclas">
          {selecionando ? <span>{t('inbox.keys.select')}</span> : null}
          {approval ? (
            <>
              <span>{t('inbox.keys.approve')}</span>
              <span>{t('inbox.keys.decline')}</span>
            </>
          ) : null}
          <span>{t('inbox.keys.move')}</span>
          <span>{t('inbox.keys.archive')}</span>
          <span>{t('inbox.keys.open')}</span>
        </p>
      </div>
    </section>
  )
}

export function Decision({ request }: { request: Pick<Approval, 'id'> }) {
  return <Approve key={request.id} id={request.id} keyboard always />
}

function WhereFrom({
  conversationId,
  threadId,
  item,
}: {
  conversationId: string
  threadId: string | null
  item: InboxItem
}) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const agents = useAppState((e) => e.painel?.agentes) ?? []
  const [found, setFound] = useState<{ chave: string; mensagens: Message[] } | null>(null)
  useLoad(
    (alive) =>
      api
        .mensagens(ws, conversationId, threadId ?? undefined)
        .then((all) => {
          if (!alive()) return
          const before = all.filter((m) => m.texto.trim() && m.criadoEm <= item.em)
          setFound({ chave: item.chave, mensagens: before.slice(-2) })
        })
        .catch(() => {}),
    [ws, conversationId, threadId, item.chave],
  )
  if (found?.chave !== item.chave || !found.mensagens.length) return null
  return (
    <div className="cxa-origem">
      <p>{t('inbox.preview.cameFrom')}</p>
      {found.mensagens.map((m) => {
        const agentEntry = m.autorTipo === 'agent' ? agents.find((x) => x.id === m.autorId) : undefined
        return (
          <div key={m.id} className={`cxa-fala ${m.autorTipo === 'person' ? 'pessoa' : 'agente'}`}>
            {agentEntry && (
              <span role="img" aria-label={agentEntry.nome}>
                <Broto color={agentEntry.cor} state="idle" agentId={agentEntry.id} size={24} />
              </span>
            )}
            <div>
              <TextBlock text={m.texto} />
            </div>
          </div>
        )
      })}
    </div>
  )
}

function Reply({
  conversationId,
  threadId,
  name: nome,
}: {
  conversationId: string
  threadId: string | null
  name: string
}) {
  const { t } = useT()
  const ws = useAppState((e) => e.ws) as string
  const [response, setResponse] = useState('')
  const [status, setStatus] = useState<'sending' | 'sent' | 'failed' | null>(null)
  const sending = useRef(false)
  const field = useRef<HTMLInputElement>(null)
  const write = (text: string) => {
    if (sending.current) return
    setResponse(text)
    setStatus(null)
  }
  const reply = async () => {
    if (!response.trim() || sending.current) return
    setStatus('sending')
    const result = await sendReply(sending, response, (text) => api.envia(ws, conversationId, text, threadId))
    if (result === 'ignored') return
    if (result === 'sent') setResponse('')
    setStatus(result)
  }
  const hint = threadId ? t('inbox.preview.replyThread') : t('inbox.preview.replyTo', { nome })
  return (
    <>
      <form
        className="cxa-responder"
        onSubmit={(e) => {
          e.preventDefault()
          reply()
        }}
      >
        <input
          ref={field}
          value={response}
          readOnly={status === 'sending'}
          onChange={(e) => write(e.target.value)}
          placeholder={hint}
          aria-label={hint}
        />
        <DictateButton ws={ws} field={field} text={response} onChange={write} />
        <button
          type="submit"
          className="cxa-enviar"
          aria-label={t('inbox.preview.reply')}
          disabled={!response.trim() || status === 'sending'}
        >
          <Icon name="enviar" size={18} />
        </button>
      </form>
      {status === 'sent' && <output className="papel-texto-pronto pequeno">{t('inbox.preview.sent')}</output>}
      {status === 'failed' && (
        <p className="erro-texto" role="alert">
          {t('inbox.preview.notSent')}
        </p>
      )}
    </>
  )
}
