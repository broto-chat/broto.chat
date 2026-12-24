import { useMemo, useSyncExternalStore } from 'react'
import * as r from './draft'

const listeners = new Set<() => void>()
let version = 0
const notify = () => {
  version++
  for (const o of listeners) o()
}

function storage(): r.Armazem | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

function using<T>(f: (a: r.Armazem) => T, change: boolean): T | null {
  const a = storage()
  if (!a) return null
  const v = f(a)
  if (change) notify()
  return v
}

export const drafts = {
  abre: (c: r.ChaveRascunho) => using((a) => r.abre(a, c, Date.now()), false),
  guarda: (c: r.ChaveRascunho, text: string) => using((a) => r.guarda(a, c, text, Date.now()), true),
  apaga: (c: r.ChaveRascunho) => using((a) => r.apaga(a, c, Date.now()), true),
  troca: (from: r.ChaveRascunho | null, textOf: string, target: r.ChaveRascunho) =>
    using((a) => r.trocaDeConversa(a, from, textOf, target, Date.now()), true),
  apagaDaConta: (person: string) => using((a) => r.apagaDaConta(a, person, Date.now()), true),
  apagaDaConversa: (ws: string, conversation: string) =>
    using((a) => r.apagaDaConversa(a, ws, conversation, Date.now()), true),
  podaSemAcesso: (person: string, ws: string, visible: ReadonlySet<string>) =>
    using((a) => r.podaSemAcesso(a, person, ws, visible, Date.now()), true),
}

export function useListDrafts(person: string | undefined, ws: string | undefined) {
  const v = useSyncExternalStore(
    (f) => {
      listeners.add(f)
      return () => listeners.delete(f)
    },
    () => version,
  )
  // biome-ignore lint/correctness/useExhaustiveDependencies: the version says when the store changed
  return useMemo(
    () =>
      (person && ws ? using((a) => r.daLista(a, person, ws, Date.now()), false) : null) ??
      new Map<string, string>(),
    [person, ws, v],
  )
}
