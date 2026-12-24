import { useOnUnmount } from './internal'

export function useDropMicrophoneOnExit(drop: () => void) {
  useOnUnmount(drop)
}
