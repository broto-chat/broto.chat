import { useSync, useSyncBeforePaint } from './internal'

export function useOnOpenConversation(ws: string, id: string, doOpen: () => () => void) {
  useSync(doOpen, [ws, id])
}

export function useConversationScroll(scroll: () => void, keys: readonly unknown[]) {
  useSyncBeforePaint(scroll, keys)
}
