import { useSync } from './internal'

export function useCancelInputOnExit(ws: string, cancel: (ws: string) => void) {
  useSync(() => () => cancel(ws), [ws])
}
