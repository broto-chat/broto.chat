import type { Notice } from '@broto/types'
import { useEffect, useEffectEvent } from 'react'
import { listenNotices } from '../cliente/store'

export type LoadSearch = (alive: () => boolean) => unknown

export interface LoadOptions {
  aviso?: (a: Notice) => boolean
  aCada?: number | null
  espera?: number
}

export interface Schedule {
  espera?: number
  aCada?: number | null
  ouve?: (reload: () => void) => () => void
}

export function startLoad(f: LoadSearch, { espera = 0, aCada = null, ouve }: Schedule = {}) {
  let viva = true
  const alive = () => viva
  const exec = () => {
    if (viva) void f(alive)
  }
  const first = espera > 0 ? setTimeout(exec, espera) : undefined
  if (espera <= 0) exec()
  const interval = aCada ? setInterval(exec, aCada) : undefined
  const target = ouve?.(exec)
  return () => {
    viva = false
    clearTimeout(first)
    clearInterval(interval)
    target?.()
  }
}

export function useLoad(
  f: LoadSearch,
  keys: readonly unknown[],
  { aviso, aCada = null, espera = 0 }: LoadOptions = {},
) {
  const search = useEffectEvent(f)
  const matter = useEffectEvent((a: Notice) => aviso?.(a) ?? false)
  const listenNotice = aviso !== undefined
  useEffect(
    () =>
      startLoad((alive) => search(alive), {
        espera,
        aCada,
        ...(listenNotice ? { ouve: (reload) => listenNotices((a) => matter(a) && reload()) } : {}),
      }),
    [espera, aCada, listenNotice, ...keys],
  )
}
