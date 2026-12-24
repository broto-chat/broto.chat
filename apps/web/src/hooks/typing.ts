import { useMemo, useRef } from 'react'
import { useSync } from './internal'
import { useAfter } from './teamPackage'

export const WRITING_MS = 1500

export function useTypingNotice(text: string, notify: ((writing: boolean) => void) | undefined) {
  const writing = Boolean(text.trim())
  useSync(() => notify?.(writing), [text])
  useAfter(() => notify?.(false), writing ? WRITING_MS : null, [text])
}

export function useTyping<T extends { para: () => void }>(create: () => T, keys: readonly unknown[]) {
  const createNow = useRef(create)
  createNow.current = create
  const typing = useMemo(() => createNow.current(), [...keys])
  useSync(() => typing.para, [typing])
  return typing
}
