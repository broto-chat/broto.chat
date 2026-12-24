import { translate } from '@broto/types'
import { type ReactNode, useRef, useState } from 'react'
import { useFocus } from '../ganchos/dom'
import { useEvent } from '../ganchos/event'
import { useWindowFocus } from '../ganchos/window'
import { IconButton } from './base'

export function Modal({
  titulo,
  texto,
  fecha,
  children,
  rodape,
  largura = 'estreito',
  preso,
  focaTitulo,
}: {
  titulo: string
  texto?: string
  fecha: () => void
  children?: ReactNode
  rodape?: ReactNode
  largura?: 'estreito' | 'medio' | 'largo'
  preso?: boolean
  focaTitulo?: number
}) {
  const inbox = useRef<HTMLDialogElement>(null)
  const [leaving, setLeaving] = useState(false)
  const header = useRef<HTMLHeadingElement>(null)
  const exit = () => !preso && setLeaving(true)
  useWindowFocus(inbox)
  useFocus(() => (focaTitulo ? header.current : null), [focaTitulo])
  useEvent('janela', 'keydown', (e) => {
    if (e.key !== 'Escape' || document.querySelector('.balao')) return
    e.stopPropagation()
    exit()
  })
  useEvent('janela', 'keydown', (e) => {
    if (e.key !== 'Tab' || !inbox.current) return
    const foc = [
      ...inbox.current.querySelectorAll<HTMLElement>(
        'a[href], button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])',
      ),
    ]
    const first = foc[0]
    const last = foc[foc.length - 1]
    if (!first || !last) return
    const active = document.activeElement
    const outside = !inbox.current.contains(active)
    if (e.shiftKey && (active === first || outside)) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && (active === last || outside)) {
      e.preventDefault()
      first.focus()
    }
  })
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: clicking outside closes; the keyboard closes with Esc
    <div
      className={`fundo-modal${leaving ? ' saindo' : ''}`}
      onMouseDown={(e) => e.target === e.currentTarget && exit()}
      onAnimationEnd={(e) => leaving && e.target === e.currentTarget && fecha()}
    >
      <dialog open ref={inbox} className={`modal modal-${largura}`} aria-label={titulo} aria-modal="true">
        <header className="modal-topo">
          <div>
            <h2 ref={header} tabIndex={focaTitulo === undefined ? undefined : -1}>
              {titulo}
            </h2>
            {texto && <p className="discreto pequeno">{texto}</p>}
          </div>
          <IconButton icone="x" rotulo={translate('ui.modal.close')} onClick={exit} disabled={preso} />
        </header>
        {children && <div className="modal-corpo">{children}</div>}
        {rodape && <footer className="modal-rodape">{rodape}</footer>}
      </dialog>
    </div>
  )
}

export function Confirm({
  titulo,
  texto,
  acao,
  perigo = true,
  fecha,
  confirma,
}: {
  titulo: string
  texto: ReactNode
  acao: string
  perigo?: boolean
  fecha: () => void
  confirma: () => void | Promise<void>
}) {
  return (
    <Modal
      titulo={titulo}
      fecha={fecha}
      rodape={
        <>
          <span className="espaco" />
          <button type="button" className="botao botao-fantasma" onClick={fecha}>
            {translate('ui.modal.cancel')}
          </button>
          <button
            type="button"
            className={`botao ${perigo ? 'botao-perigo' : 'botao-principal'}`}
            onClick={async () => {
              await confirma()
              fecha()
            }}
          >
            {acao}
          </button>
        </>
      }
    >
      <div className="confirma-texto">{texto}</div>
    </Modal>
  )
}
