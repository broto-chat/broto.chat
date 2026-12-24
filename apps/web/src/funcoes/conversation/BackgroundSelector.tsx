import { useRef, useState } from 'react'
import {
  BACKGROUNDS,
  type Backdrop,
  backgroundOf,
  changeBackground,
  hasOwn,
  useBackgrounds,
} from '../../comum/conversationBackground'
import { type Key, useT } from '../../comum/i18n'
import { useEvent } from '../../ganchos/event'
import { Segmented } from '../../primitivas/base'
import { Icon } from '../../primitivas/Icon'

const BACKGROUND_NAME: Record<Backdrop, Key> = {
  nenhum: 'chat.background.none',
  pontos: 'chat.background.dots',
  brotos: 'chat.background.sprouts',
  ceu: 'chat.background.sky',
  cor: 'chat.background.color',
}

export function BackgroundSelector({ ws, conversaId }: { ws: string; conversaId: string }) {
  const { t } = useT()
  const [preferences, save] = useBackgrounds(ws)
  const [open, setOpen] = useState(false)
  const [scope, setScope] = useState<'todas' | 'esta'>(() =>
    hasOwn(preferences, conversaId) ? 'esta' : 'todas',
  )
  const inbox = useRef<HTMLDivElement>(null)
  const current = backgroundOf(preferences, conversaId)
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
        <Icon nome="direita" tamanho={13} />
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
                onClick={() => save(changeBackground(preferences, scope, conversaId, f.id as Backdrop))}
              >
                <span>{t(BACKGROUND_NAME[f.id])}</span>
                {current === f.id && <Icon nome="ok" tamanho={14} />}
              </button>
            ))}
          </div>
          <hr />
          <Segmented<'todas' | 'esta'>
            rotulo={t('chat.background.appliesTo')}
            valor={scope}
            opcoes={[
              { valor: 'todas', texto: t('chat.background.all') },
              { valor: 'esta', texto: t('chat.background.thisOne') },
            ]}
            muda={(e) => {
              setScope(e)
              if (e === 'todas' && hasOwn(preferences, conversaId))
                save(changeBackground(preferences, 'todas', conversaId, preferences.todas))
            }}
          />
          <p className="discreto pequeno">{t('chat.background.privacy')}</p>
        </div>
      )}
    </div>
  )
}
