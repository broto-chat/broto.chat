import { useMemo, useRef } from 'react'
import { useSync } from './internal'

export function useOnOpenConversation(id: string | undefined, doOpen: (id: string) => () => void) {
  useSync(() => (id ? doOpen(id) : undefined), [id])
}

export function useTyping<T extends { para: () => void }>(create: () => T, keys: readonly unknown[]) {
  const createNow = useRef(create)
  createNow.current = create
  const typing = useMemo(() => createNow.current(), [...keys])
  useSync(() => typing.para, [typing])
  return typing
}
