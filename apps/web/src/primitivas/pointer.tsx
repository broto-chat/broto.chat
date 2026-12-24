import { type PointerWay, temperament } from '@broto/mascot/comportamento'
import { type ReactNode, type RefObject, useRef } from 'react'
import { useElementPointer } from '../ganchos/mascot'
import { react } from './Broto'

export const PAUSE_MS = 600
export const REPEAT_MS = 10000
export const FAST_SPEED = 1500
export const INSIST_MS = 3000

export interface PointerOptions {
  toca: (reaction: string) => void
  chance: number
  jeito: PointerWay
  ocupado: () => boolean
  brinca: boolean
  rapido?: boolean
  agora?: () => number
  aleatorio?: () => number
  set?: (f: () => void, ms: number) => unknown
  clear?: (h: unknown) => void
}

export function createPointer(op: PointerOptions) {
  const now = op.agora ?? (() => Date.now())
  const random = op.aleatorio ?? Math.random
  const set = op.set ?? ((f, ms) => setTimeout(f, ms))
  const clear = op.clear ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>))
  let pause: unknown
  let insist: unknown
  let lastOne = Number.NEGATIVE_INFINITY
  let lastMov: { x: number; y: number; t: number } | undefined
  let ignored = false

  const free = () => now() - lastOne >= REPEAT_MS
  const mark = () => {
    lastOne = now()
  }

  function schedulePause() {
    clear(pause)
    pause = set(() => {
      if (op.ocupado() || !free()) return
      if (random() < op.chance) {
        op.toca(op.jeito)
        mark()
      }
    }, PAUSE_MS)
  }

  return {
    entra() {
      ignored = false
      lastMov = undefined
      schedulePause()
      clear(insist)
      insist = set(() => {
        if (op.ocupado() && !ignored) {
          ignored = true
          op.toca('ignora-ponteiro')
        }
      }, INSIST_MS)
    },
    mexe(x: number, y: number) {
      const t = now()
      if (lastMov && t > lastMov.t) {
        const v = (Math.hypot(x - lastMov.x, y - lastMov.y) / (t - lastMov.t)) * 1000
        if (op.rapido !== false && v > FAST_SPEED && free() && !op.ocupado()) {
          op.toca(op.brinca ? 'brinca-ponteiro' : 'vigia-ponteiro')
          mark()
        }
      }
      lastMov = { x, y, t }
      if (free()) schedulePause()
    },
    sai() {
      clear(pause)
      clear(insist)
      lastMov = undefined
    },
  }
}

const PLAYFUL = new Set(['excite', 'curieux', 'heureux'])

export function useCardPointer(
  ref: RefObject<HTMLElement | null>,
  agentId: string | undefined,
  options: { expressao?: string | undefined; ocupado?: boolean; rapido?: boolean } = {},
) {
  const { expressao, ocupado = false, rapido = true } = options
  useElementPointer(
    ref,
    (card) => {
      if (!agentId) return null
      if (typeof matchMedia !== 'function' || !matchMedia('(hover: hover)').matches) return null
      const t = temperament(agentId, expressao)
      return createPointer({
        toca: (r) =>
          react(agentId, r, { prioridade: 'ponteiro', so: card.querySelector<HTMLElement>('.broto') }),
        chance: t.ponteiro,
        jeito: t.jeitoPonteiro,
        ocupado: () => ocupado,
        brinca: PLAYFUL.has(expressao ?? 'neutre'),
        rapido,
      })
    },
    [agentId, expressao, ocupado, rapido],
  )
}

export function ItemWithPointer({
  agenteId,
  expressao,
  ocupado,
  className,
  children,
}: {
  agenteId: string | undefined
  expressao?: string | undefined
  ocupado?: boolean
  className?: string
  children: ReactNode
}) {
  const ref = useRef<HTMLLIElement>(null)
  useCardPointer(ref, agenteId, { expressao, ocupado: ocupado ?? false })
  return (
    <li ref={ref} className={className}>
      {children}
    </li>
  )
}
