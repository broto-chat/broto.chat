import type { Approval, Message as Msg } from '@broto/types'
import { useRef, useState } from 'react'
import { api } from '../../client/api'
import { useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { useLoad } from '../../hooks/load'
import { useNotices } from '../../hooks/notices'
import { Icon } from '../../primitives/Icon'
import { ChatBubble } from './Chat'
import { ConversationScheduled } from './ConversationScheduled'
import { DownloadConversation } from './DownloadConversation'
import { DraftField, type FieldHandle } from './DraftField'
import { merge } from './merge'
import { SidePanel } from './SidePanel'

export function Thread({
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
  const ws = useAppState((e) => e.ws) as string
  const eu = useAppState((e) => e.conta?.pessoa?.id) ?? ''
  const howIDidIt = useAppState((e) => e.painel?.workspace.ajustes.comoFizAberto ?? false)
  const [ms, setMs] = useState<Msg[]>([])
  const field = useRef<FieldHandle>(null)
  useLoad(() => api.mensagens(ws, conversaId, threadId).then(setMs), [ws, conversaId, threadId])
  useNotices((a) => {
    if (a.tipo === 'mensagem' && a.mensagem.threadId === threadId)
      setMs((l) => (l.some((m) => m.id === a.mensagem.id) ? l : [...l, a.mensagem]))
  })
  return (
    <SidePanel
      label={t('chat.thread.title')}
      onClose={fecha}
      enter
      focus="textarea"
      back={`#msg-${threadId} .msg-respostas`}
    >
      {(close) => (
        <>
          <header className="painel-topo">
            <span className="painel-titulo">{t('chat.thread.title')}</span>
            <span className="discreto pequeno">
              {plural('chat.thread.replies', Math.max(0, ms.length - 1))}
            </span>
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
            <button type="button" className="topo-botao" aria-label={t('chat.thread.close')} onClick={close}>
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
        </>
      )}
    </SidePanel>
  )
}
