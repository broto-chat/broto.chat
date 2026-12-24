import { type RefObject, useCallback, useState } from 'react'
import { useEvent } from './event'
import { useSyncBeforePaint } from './internal'

export interface BubblePosition {
  top: number
  left: number
  minWidth: number
  acima: boolean
}

export function computePosition(
  r: { top: number; bottom: number; left: number; width: number },
  bubble: { alto: number; largo: number },
  janela: { altura: number; largura: number },
): BubblePosition {
  const below = janela.altura - r.bottom
  const above = below < bubble.alto + 12 && r.top > below
  const left = Math.max(8, Math.min(r.left, janela.largura - bubble.largo - 8))
  return { top: above ? r.top - bubble.alto - 6 : r.bottom + 6, left, minWidth: r.width, acima: above }
}

export function useBubblePosition(
  open: boolean,
  ancora: RefObject<HTMLElement | null>,
  bubble: RefObject<HTMLElement | null>,
) {
  const [pos, setPos] = useState<BubblePosition | null>(null)
  const position = useCallback(() => {
    const a = ancora.current
    const b = bubble.current
    if (!a) return
    const r = a.getBoundingClientRect()
    setPos(
      computePosition(
        r,
        { alto: b?.offsetHeight ?? 280, largo: b?.offsetWidth ?? r.width },
        { altura: window.innerHeight, largura: window.innerWidth },
      ),
    )
  }, [ancora, bubble])
  useSyncBeforePaint(() => {
    if (!open) {
      setPos(null)
      return
    }
    position()
  }, [open, position, pos === null])
  useEvent(
    'janela',
    'scroll',
    (e) => {
      if (bubble.current?.contains(e.target as Node)) return
      position()
    },
    { captura: true, ligado: open },
  )
  useEvent('janela', 'resize', position, { ligado: open })
  return pos
}
