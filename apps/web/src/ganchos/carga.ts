import type { Notice } from '@broto/types'
import { useEffect, useEffectEvent } from 'react'
import { listenNotices } from '../cliente/store'

export type Busca = (vivo: () => boolean) => unknown

export interface OpcoesDaCarga {
  aviso?: (a: Notice) => boolean
  aCada?: number | null
  espera?: number
}

export interface Agenda {
  espera?: number
  aCada?: number | null
  ouve?: (recarrega: () => void) => () => void
}

export function comecaCarga(f: Busca, { espera = 0, aCada = null, ouve }: Agenda = {}) {
  let viva = true
  const vivo = () => viva
  const roda = () => {
    if (viva) void f(vivo)
  }
  const primeira = espera > 0 ? setTimeout(roda, espera) : undefined
  if (espera <= 0) roda()
  const intervalo = aCada ? setInterval(roda, aCada) : undefined
  const para = ouve?.(roda)
  return () => {
    viva = false
    clearTimeout(primeira)
    clearInterval(intervalo)
    para?.()
  }
}

export function useCarrega(
  f: Busca,
  chaves: readonly unknown[],
  { aviso, aCada = null, espera = 0 }: OpcoesDaCarga = {},
) {
  const busca = useEffectEvent(f)
  const interessa = useEffectEvent((a: Notice) => aviso?.(a) ?? false)
  const ouveAviso = aviso !== undefined
  useEffect(
    () =>
      comecaCarga((vivo) => busca(vivo), {
        espera,
        aCada,
        ...(ouveAviso ? { ouve: (recarrega) => listenNotices((a) => interessa(a) && recarrega()) } : {}),
      }),
    [espera, aCada, ouveAviso, ...chaves],
  )
}
