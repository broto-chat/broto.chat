import { useSincroniza } from './internal'

export type Busca = (vivo: () => boolean) => unknown

export function comecaCarga(f: Busca) {
  let viva = true
  void f(() => viva)
  return () => {
    viva = false
  }
}

export function useCarrega(f: Busca, chaves: readonly unknown[]) {
  useSincroniza(() => comecaCarga(f), chaves)
}
