import { hideAsync } from 'expo-splash-screen'
import { useOnMount, useSync } from './internal'

export function useStartApp(start: () => Promise<void>) {
  useOnMount(() => void start())
}

export function useHideOpening(ready: boolean) {
  useSync(() => {
    if (ready) void hideAsync().catch(() => {})
  }, [ready])
}

export function useNoticeTouches(enabled: boolean, listen: () => () => void) {
  useSync(() => (enabled ? listen() : undefined), [enabled])
}
