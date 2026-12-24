import { type PointerWay, temperament } from '@broto/mascote/comportamento'
import { type ReactNode, type RefObject, useRef } from 'react'
import { usePonteiroNoElemento } from '../ganchos/mascote'
import { reage } from './Broto'

export const PAUSA_MS = 600
export const REPETE_MS = 10000
export const VELOCIDADE_RAPIDA = 1500
export const INSISTE_MS = 3000

export interface OpcoesPonteiro {
  toca: (reacao: string) => void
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

export function criarPonteiro(op: OpcoesPonteiro) {
  const agora = op.agora ?? (() => Date.now())
  const aleatorio = op.aleatorio ?? Math.random
  const set = op.set ?? ((f, ms) => setTimeout(f, ms))
  const clear = op.clear ?? ((h) => clearTimeout(h as ReturnType<typeof setTimeout>))
  let pausa: unknown
  let insiste: unknown
  let ultima = Number.NEGATIVE_INFINITY
  let ultimoMov: { x: number; y: number; t: number } | undefined
  let ignorou = false

  const livre = () => agora() - ultima >= REPETE_MS
  const marca = () => {
    ultima = agora()
  }

  function agendaPausa() {
    clear(pausa)
    pausa = set(() => {
      if (op.ocupado() || !livre()) return
      if (aleatorio() < op.chance) {
        op.toca(op.jeito)
        marca()
      }
    }, PAUSA_MS)
  }

  return {
    entra() {
      ignorou = false
      ultimoMov = undefined
      agendaPausa()
      clear(insiste)
      insiste = set(() => {
        if (op.ocupado() && !ignorou) {
          ignorou = true
          op.toca('ignora-ponteiro')
        }
      }, INSISTE_MS)
    },
    mexe(x: number, y: number) {
      const t = agora()
      if (ultimoMov && t > ultimoMov.t) {
        const v = (Math.hypot(x - ultimoMov.x, y - ultimoMov.y) / (t - ultimoMov.t)) * 1000
        if (op.rapido !== false && v > VELOCIDADE_RAPIDA && livre() && !op.ocupado()) {
          op.toca(op.brinca ? 'brinca-ponteiro' : 'vigia-ponteiro')
          marca()
        }
      }
      ultimoMov = { x, y, t }
      if (livre()) agendaPausa()
    },
    sai() {
      clear(pausa)
      clear(insiste)
      ultimoMov = undefined
    },
  }
}

const BRINCALHAO = new Set(['excite', 'curieux', 'heureux'])

export function usePonteiroNoCard(
  ref: RefObject<HTMLElement | null>,
  agenteId: string | undefined,
  opcoes: { expressao?: string | undefined; ocupado?: boolean; rapido?: boolean } = {},
) {
  const { expressao, ocupado = false, rapido = true } = opcoes
  usePonteiroNoElemento(
    ref,
    (card) => {
      if (!agenteId) return null
      if (typeof matchMedia !== 'function' || !matchMedia('(hover: hover)').matches) return null
      const t = temperament(agenteId, expressao)
      return criarPonteiro({
        toca: (r) =>
          reage(agenteId, r, { prioridade: 'ponteiro', so: card.querySelector<HTMLElement>('.broto') }),
        chance: t.ponteiro,
        jeito: t.jeitoPonteiro,
        ocupado: () => ocupado,
        brinca: BRINCALHAO.has(expressao ?? 'neutre'),
        rapido,
      })
    },
    [agenteId, expressao, ocupado, rapido],
  )
}

export function ItemComPonteiro({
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
  usePonteiroNoCard(ref, agenteId, { expressao, ocupado: ocupado ?? false })
  return (
    <li ref={ref} className={className}>
      {children}
    </li>
  )
}
