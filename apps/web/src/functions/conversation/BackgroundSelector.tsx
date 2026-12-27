import { useRef, useState } from 'react'
import {
  BACKGROUNDS,
  type Backdrop,
  backgroundOf,
  changeBackground,
  hasOwn,
  useBackgrounds,
} from '../../common/conversationBackground'
import { type Key, useT } from '../../common/i18n'
import { useEvent } from '../../hooks/event'
import { Segmented } from '../../primitives/base'
import { Icon } from '../../primitives/Icon'

const BACKGROUND_NAME: Record<Backdrop, Key> = {
  nenhum: 'chat.background.none',
  pontos: 'chat.background.dots',
  brotos: 'chat.background.sprouts',
  ceu: 'chat.background.sky',
  cor: 'chat.background.color',
}

export function BackgroundSelector({ ws, conversationId }: { ws: string; conversationId: string }) {
  const { t } = useT()
  const [preferences, save] = useBackgrounds(ws)
  const [open, setOpen] = useState(false)
  const [scope, setScope] = useState<'todas' | 'esta'>(() =>
    hasOwn(preferences, conversationId) ? 'esta' : 'todas',
  )
  const inbox = useRef<HTMLDivElement>(null)
  const current = backgroundOf(preferences, conversationId)
  useEvent(
    'documento',
    'mousedown',
    (e) => {
      if (!inbox.current?.contains(e.target as Node)) setOpen(false)
    },
    { ligado: open },
  )
  useEvent('documento', 'keydown', (e) => e.key === 'Escape' && setOpen(false), { ligado: open })
  return (
    <div className="seletor-fundo" ref={inbox}>
      <button
        type="button"
        className="conversa-menu-linha"
        aria-label={t('chat.background.title')}
        title={t('chat.background.title')}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <span>{t('chat.background.heading')}</span>
        <small>{t(BACKGROUND_NAME[current])}</small>
        <Icon name="direita" size={13} />
      </button>
      {open && (
        <div className="painel-fundo" role="dialog" aria-label={t('chat.background.title')}>
          <div role="radiogroup" aria-label={t('chat.background.heading')}>
            {BACKGROUNDS.map((f) => (
              // biome-ignore lint/a11y/useSemanticElements: our own menu row with a check
              <button
                key={f.id}
                type="button"
                role="radio"
                aria-checked={current === f.id}
                className="conversa-menu-linha"
                onClick={() => save(changeBackground(preferences, scope, conversationId, f.id as Backdrop))}
              >
                <span>{t(BACKGROUND_NAME[f.id])}</span>
                {current === f.id && <Icon name="ok" size={14} />}
              </button>
            ))}
          </div>
          <hr />
          <Segmented<'todas' | 'esta'>
            label={t('chat.background.appliesTo')}
            value={scope}
            options={[
              { valor: 'todas', texto: t('chat.background.all') },
              { valor: 'esta', texto: t('chat.background.thisOne') },
            ]}
            onChange={(e) => {
              setScope(e)
              if (e === 'todas' && hasOwn(preferences, conversationId))
                save(changeBackground(preferences, 'todas', conversationId, preferences.todas))
            }}
          />
          <p className="discreto pequeno">{t('chat.background.privacy')}</p>
        </div>
      )}
    </div>
  )
}
