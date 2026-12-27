import type { Approval, Message as Msg } from '@broto/types'
import { useRef, useState } from 'react'
import { api } from '../../client/api'
import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { useFetched } from '../../hooks/fetched'
import { useNotices } from '../../hooks/notices'
import { Icon } from '../../primitives/Icon'
import { Failure, Skeleton } from '../../primitives/States'
import { ChatBubble } from './Chat'
import { ConversationScheduled } from './ConversationScheduled'
import { DownloadConversation } from './DownloadConversation'
import { DraftField, type FieldHandle } from './DraftField'
import { merge } from './merge'
import { SidePanel } from './SidePanel'

export function Thread({
  conversationId,
  threadId,
  onAnnounce,
  approvals,
  channel,
  onClose,
}: {
  conversationId: string
  threadId: string
  onAnnounce: (text: string) => void
  approvals: Approval[]
  channel: boolean
  onClose: () => void
}) {
  const { t, plural } = useT()
  const ws = useAppState((e) => e.ws) as string
  const eu = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  const howIDidIt = useAppState((e) => e.painel?.workspace.ajustes.comoFizAberto ?? false)
  const field = useRef<FieldHandle>(null)
  const messages = useFetched<Msg[]>(
    () => api.mensagens(ws, conversationId, threadId),
    [ws, conversationId, threadId],
  )
  const ms = messages.data ?? []
  useNotices((a) => {
    if (a.tipo === 'mensagem' && a.mensagem.threadId === threadId)
      messages.change((l) => (l.some((m) => m.id === a.mensagem.id) ? l : [...l, a.mensagem]))
  })
  return (
    <SidePanel
      label={t('chat.thread.title')}
      onClose={onClose}
      enter
      focus="textarea"
      back={`#msg-${threadId} .msg-respostas`}
    >
      {(close) => (
        <>
          <header className="painel-topo">
            <span className="painel-titulo">{t('chat.thread.title')}</span>
            {messages.data && (
              <span className="discreto pequeno">
                {plural('chat.thread.replies', Math.max(0, ms.length - 1))}
              </span>
            )}
            <span className="espaco" />
            <DownloadConversation
              ws={ws}
              conversationId={conversationId}
              threadId={threadId}
              empty={ms.length === 0}
              className="topo-botao topo-botao-32"
              label={t('chat.download.thread')}
              size={16}
            />
            <button type="button" className="topo-botao" aria-label={t('chat.thread.close')} onClick={close}>
              <Icon name="x" size={16} />
            </button>
          </header>
          <div className="linha-tempo estreita">
            {!messages.data &&
              (messages.failed ? <Failure level="h3" onTry={messages.retry} /> : <Skeleton />)}
            {ms.map((m, i) => (
              <ChatBubble
                key={m.id}
                m={m}
                approvals={approvals}
                channel={channel}
                grouped={merge(m, ms[i - 1])}
                comoFizAberto={howIDidIt}
              />
            ))}
          </div>
          <div className="conversa-rodape">
            <ConversationScheduled
              ws={ws}
              conversationId={conversationId}
              threadId={threadId}
              field={field}
            />
            <DraftField
              ref={field}
              chave={{ pessoa: eu, ws, conversa: conversationId, thread: threadId }}
              anuncia={onAnnounce}
              to={t('chat.thread.to')}
              placeholder={t('chat.thread.reply')}
              onSend={async (text) => {
                await api.envia(ws, conversationId, text, threadId)
              }}
              schedule={async (text, when) => {
                await api.agendaMensagem(ws, conversationId, text, when, threadId)
                onAnnounce(t('chat.compose.scheduled'))
              }}
            />
          </div>
        </>
      )}
    </SidePanel>
  )
}
