import { translate } from '@broto/types'
import { type ReactNode, useRef, useState } from 'react'
import { useFocus } from '../hooks/dom'
import { useEvent } from '../hooks/event'
import { useTabTrap } from '../hooks/tabTrap'
import { useWindowFocus } from '../hooks/window'
import { IconButton } from './base'

export function Modal({
  title,
  text,
  onClose,
  children,
  footer,
  width = 'estreito',
  preso,
  focusTitle,
}: {
  title: string
  text?: string
  onClose: () => void
  children?: ReactNode
  footer?: ReactNode
  width?: 'estreito' | 'medio' | 'largo'
  preso?: boolean
  focusTitle?: number
}) {
  const inbox = useRef<HTMLDialogElement>(null)
  const [leaving, setLeaving] = useState(false)
  const header = useRef<HTMLHeadingElement>(null)
  const exit = () => !preso && setLeaving(true)
  useWindowFocus(inbox)
  useFocus(() => (focusTitle ? header.current : null), [focusTitle])
  useEvent('janela', 'keydown', (e) => {
    if (e.key !== 'Escape' || document.querySelector('.balao')) return
    e.stopPropagation()
    exit()
  })
  useTabTrap(inbox)
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: clicking outside closes; the keyboard closes with Esc
    <div
      className={`fundo-modal${leaving ? ' saindo' : ''}`}
      onMouseDown={(e) => e.target === e.currentTarget && exit()}
      onAnimationEnd={(e) => leaving && e.target === e.currentTarget && onClose()}
    >
      <dialog open ref={inbox} className={`modal modal-${width}`} aria-label={title} aria-modal="true">
        <header className="modal-topo">
          <div>
            <h2 ref={header} tabIndex={focusTitle === undefined ? undefined : -1}>
              {title}
            </h2>
            {text && <p className="discreto pequeno">{text}</p>}
          </div>
          <IconButton icone="x" rotulo={translate('ui.modal.close')} onClick={exit} disabled={preso} />
        </header>
        {children && <div className="modal-corpo">{children}</div>}
        {footer && <footer className="modal-rodape">{footer}</footer>}
      </dialog>
    </div>
  )
}

export function Confirm({
  title,
  text,
  action: acao,
  danger = true,
  onClose,
  onConfirm,
}: {
  title: string
  text: ReactNode
  action: string
  danger?: boolean
  onClose: () => void
  onConfirm: () => void | Promise<void>
}) {
  return (
    <Modal
      title={title}
      onClose={onClose}
      footer={
        <>
          <span className="espaco" />
          <button type="button" className="botao botao-fantasma" onClick={onClose}>
            {translate('ui.modal.cancel')}
          </button>
          <button
            type="button"
            className={`botao ${danger ? 'botao-perigo' : 'botao-principal'}`}
            onClick={async () => {
              await onConfirm()
              onClose()
            }}
          >
            {acao}
          </button>
        </>
      }
    >
      <div className="confirma-texto">{text}</div>
    </Modal>
  )
}
