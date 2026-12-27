import type { Agent } from '@broto/types'
import { useState } from 'react'
import { toggleConversation, useAppState } from '../../client/store'
import { useT } from '../../common/i18n'
import { useEvent } from '../../hooks/event'
import { Icon } from '../../primitives/Icon'
import { BackgroundSelector } from './BackgroundSelector'
import { DownloadConversation } from './DownloadConversation'
import { ConversationVoice } from './voice/ConversationVoice'

export function ConversationMenu({
  ws,
  conversationId,
  key,
  agent,
  empty,
  onSearch,
}: {
  ws: string
  conversationId: string
  key: string
  agent: Agent | undefined
  empty: boolean
  onSearch: () => void
}) {
  const { t } = useT()
  const preferences = useAppState((e) => e.prefs)
  const [open, setOpen] = useState(false)
  const muted = preferences?.conversas.silenciadas.includes(key)
  const arquivada = preferences?.conversas.arquivadas.includes(key)
  useEvent('documento', 'keydown', (e) => e.key === 'Escape' && setOpen(false), { ligado: open })
  const does = (f: () => void) => () => {
    f()
    setOpen(false)
  }
  return (
    <div className="conversa-topo-mais">
      <button
        type="button"
        className="conversa-topo-botao"
        aria-label={t('chat.header.more')}
        title={t('chat.header.more')}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <Icon name="pontos" size={17} />
      </button>
      {open && (
        <button
          type="button"
          className="fundo-transparente"
          aria-label={t('chat.header.closeMenu')}
          tabIndex={-1}
          onClick={() => setOpen(false)}
        />
      )}
      <div className={`conversa-menu ${open ? 'menu' : 'fechado'}`}>
        <button type="button" className="conversa-menu-linha" onClick={does(onSearch)}>
          <span>{t('chat.search.label')}</span>
          <kbd>⌘F</kbd>
        </button>
        <DownloadConversation
          ws={ws}
          conversationId={conversationId}
          threadId={null}
          empty={empty}
          className="conversa-menu-linha"
          label={t('chat.download.markdown')}
          withText
        />
        <BackgroundSelector ws={ws} conversationId={conversationId} />
        {agent && <ConversationVoice ws={ws} conversationId={conversationId} agent={agent} />}
        <hr />
        <button
          type="button"
          className="conversa-menu-linha"
          onClick={does(() => toggleConversation('silenciadas', key))}
        >
          <span>{muted ? t('shell.list.unmute') : t('shell.list.mute')}</span>
        </button>
        <button
          type="button"
          className="conversa-menu-linha"
          onClick={does(() => toggleConversation('arquivadas', key))}
        >
          <span>{arquivada ? t('shell.list.unarchive') : t('shell.list.archive')}</span>
        </button>
      </div>
    </div>
  )
}
