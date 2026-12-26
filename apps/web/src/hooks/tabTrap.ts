import type { RefObject } from 'react'
import { useEvent } from './event'

export const TABBABLE =
  'a[href], button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])'

export function wrapTarget<T>(list: T[], active: T | null, back: boolean): T | null {
  const first = list[0]
  const last = list[list.length - 1]
  if (first === undefined || last === undefined) return null
  const outside = active === null || !list.includes(active)
  if (back) return outside || active === first ? last : null
  return outside || active === last ? first : null
}

export function movesInside<T>(list: T[], active: T, back: boolean, precedes: (el: T, at: T) => boolean) {
  return !back || list.some((el) => precedes(el, active))
}

const precedes = (el: Node, at: Node) =>
  Boolean(at.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_PRECEDING)

export function useTabTrap(
  ref: RefObject<HTMLElement | null>,
  { on = true, skip }: { on?: boolean; skip?: string } = {},
) {
  useEvent(
    'janela',
    'keydown',
    (e) => {
      const inbox = ref.current
      if (e.key !== 'Tab' || !inbox || (skip && document.querySelector(skip))) return
      const list = [...inbox.querySelectorAll<HTMLElement>(TABBABLE)].filter((el) => !el.closest('[hidden]'))
      const active = document.activeElement as HTMLElement | null
      const inside = active && inbox.contains(active)
      if (inside && !list.includes(active) && movesInside<Node>(list, active, e.shiftKey, precedes)) return
      const target = wrapTarget(list, active, e.shiftKey)
      if (!target) return
      e.preventDefault()
      target.focus()
    },
    { ligado: on },
  )
}
