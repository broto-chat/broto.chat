import { useOnUnmount, useSync } from './internal'

export function useDraftSwitch(key: string, swap: () => void) {
  useSync(swap, [key])
}

export function useSaveDraftOnExit(save: () => void) {
  useOnUnmount(save)
}
