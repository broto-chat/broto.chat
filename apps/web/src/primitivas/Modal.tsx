import { translate } from '@broto/types'
import { type ReactNode, useRef, useState } from 'react'
import { useFoco } from '../ganchos/dom'
import { useEvento } from '../ganchos/evento'
import { useFocoDaJanela } from '../ganchos/janela'
import { BotaoIcone } from './base'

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
  const caixa = useRef<HTMLDialogElement>(null)
  const [saindo, setSaindo] = useState(false)
  const cabecalho = useRef<HTMLHeadingElement>(null)
  const sai = () => !preso && setSaindo(true)
  useFocoDaJanela(caixa)
  useFoco(() => (focaTitulo ? cabecalho.current : null), [focaTitulo])
  useEvento('janela', 'keydown', (e) => {
    if (e.key !== 'Escape' || document.querySelector('.balao')) return
    e.stopPropagation()
    sai()
  })
  useEvento('janela', 'keydown', (e) => {
    if (e.key !== 'Tab' || !caixa.current) return
    const foc = [
      ...caixa.current.querySelectorAll<HTMLElement>(
        'a[href], button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])',
      ),
    ]
    const primeiro = foc[0]
    const ultimo = foc[foc.length - 1]
    if (!primeiro || !ultimo) return
    const ativo = document.activeElement
    const fora = !caixa.current.contains(ativo)
    if (e.shiftKey && (ativo === primeiro || fora)) {
      e.preventDefault()
      ultimo.focus()
    } else if (!e.shiftKey && (ativo === ultimo || fora)) {
      e.preventDefault()
      primeiro.focus()
    }
  })
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: clicking outside closes; the keyboard closes with Esc
    <div
      className={`fundo-modal${saindo ? ' saindo' : ''}`}
      onMouseDown={(e) => e.target === e.currentTarget && sai()}
      onAnimationEnd={(e) => saindo && e.target === e.currentTarget && fecha()}
    >
      <dialog open ref={caixa} className={`modal modal-${largura}`} aria-label={titulo} aria-modal="true">
        <header className="modal-topo">
          <div>
            <h2 ref={cabecalho} tabIndex={focaTitulo === undefined ? undefined : -1}>
              {titulo}
            </h2>
            {texto && <p className="discreto pequeno">{texto}</p>}
          </div>
          <BotaoIcone icone="x" rotulo={translate('ui.modal.close')} onClick={sai} disabled={preso} />
        </header>
        {children && <div className="modal-corpo">{children}</div>}
        {rodape && <footer className="modal-rodape">{rodape}</footer>}
      </dialog>
    </div>
  )
}

export function Confirma({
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
