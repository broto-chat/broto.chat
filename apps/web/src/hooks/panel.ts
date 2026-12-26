import { type RefObject, useRef, useState } from 'react'
import { useMedia } from './dom'
import { useEvent } from './event'
import { useOnUnmount, useSync } from './internal'
import { useTabTrap } from './tabTrap'

export const PANEL_COVERS = '(max-width: 80rem)'

const FLOATING = '.fundo-modal, .balao, .menu, .vt'
const OWN_ESCAPE = '.tela-ao-vivo'

export function closesPanel(e: {
  key: string
  defaultPrevented: boolean
  floating: boolean
  ownEscape: boolean
}) {
  return e.key === 'Escape' && !e.defaultPrevented && !e.floating && !e.ownEscape
}

export function useSidePanel(
  ref: RefObject<HTMLElement | null>,
  { close, enter, entry, fallback }: { close: () => void; enter: boolean; entry: string; fallback: string },
) {
  const covers = useMedia(PANEL_COVERS)
  const [opener] = useState(() =>
    typeof document === 'undefined' ? null : (document.activeElement as HTMLElement | null),
  )
  const closing = useRef(false)
  const floating = useRef(false)
  const first = useRef(true)

  const leave = () => {
    closing.current = true
    close()
  }

  useSync(() => {
    const onMount = first.current && enter
    first.current = false
    if (onMount || (covers && !ref.current?.contains(document.activeElement)))
      ref.current?.querySelector<HTMLElement>(entry)?.focus()
  }, [covers])

  useOnUnmount(() => {
    if (!closing.current) return
    const back =
      opener?.isConnected && opener !== document.body ? opener : document.querySelector<HTMLElement>(fallback)
    back?.focus()
  })

  useEvent(
    'janela',
    'keydown',
    () => {
      floating.current = Boolean(document.querySelector(FLOATING))
    },
    { captura: true },
  )
  useEvent('janela', 'keydown', (e) => {
    const ownEscape = e.target instanceof Element && Boolean(e.target.closest(OWN_ESCAPE))
    const { key, defaultPrevented } = e
    if (!closesPanel({ key, defaultPrevented, floating: floating.current, ownEscape })) return
    e.preventDefault()
    leave()
  })
  useTabTrap(ref, { on: covers, skip: '.fundo-modal, .balao' })

  return { leave }
}
