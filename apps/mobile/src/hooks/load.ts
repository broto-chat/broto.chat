import { useSync } from './internal'

export type Search = (alive: () => boolean) => unknown

export function startLoad(f: Search) {
  let viva = true
  void f(() => viva)
  return () => {
    viva = false
  }
}

export function useLoad(f: Search, keys: readonly unknown[]) {
  useSync(() => startLoad(f), keys)
}
