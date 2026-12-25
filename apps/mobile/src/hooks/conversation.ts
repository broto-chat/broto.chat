import { useMemo, useRef } from 'react'
import { useSincroniza } from './internal'

export function useAoAbrirConversa(id: string | undefined, abre: (id: string) => () => void) {
  useSincroniza(() => (id ? abre(id) : undefined), [id])
}

export function useDigitacao<T extends { para: () => void }>(cria: () => T, chaves: readonly unknown[]) {
  const criaAgora = useRef(cria)
  criaAgora.current = cria
  const digitacao = useMemo(() => criaAgora.current(), [...chaves])
  useSincroniza(() => digitacao.para, [digitacao])
  return digitacao
}
