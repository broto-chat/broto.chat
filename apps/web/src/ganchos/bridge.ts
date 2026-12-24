import { useEffect, useLayoutEffect, useRef } from 'react'
import { useSync } from './internal'

export const valueKey = (v: unknown) => JSON.stringify(v) ?? 'undefined'

export function useSendToApp<T>(value: T, send: (v: T) => void) {
  useSync(() => send(value), [valueKey(value)])
}

type Actions = Record<string, (...a: never[]) => unknown>

export function actionProxy(current: () => Actions | null, names: string[]) {
  return Object.fromEntries(names.map((n) => [n, (...a: never[]) => current()?.[n]?.(...a)])) as Actions
}

export function useWindowActions(name: string, actions: Actions | null) {
  const current = useRef(actions)
  useLayoutEffect(() => {
    current.current = actions
  })
  const enabled = actions !== null
  const names = Object.keys(actions ?? {}).join(',')
  useEffect(() => {
    if (!enabled) return
    const janela = window as unknown as Record<string, unknown>
    janela[name] = actionProxy(() => current.current, names.split(','))
    return () => {
      delete janela[name]
    }
  }, [name, enabled, names])
}

export interface NoticeBridge {
  ouve(f: () => void): () => void
}

export function useComputerChanges(pc: NoticeBridge | null | undefined, reload: () => void) {
  useSync(() => {
    if (!pc) return
    reload()
    return pc.ouve(reload)
  }, [pc])
}

export function useReportUpdateRollback(should: boolean, report: () => void, keys: readonly unknown[]) {
  useSync(() => {
    if (should) report()
  }, [should, ...keys])
}
