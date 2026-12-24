export const SETTLE_MS = 1000

export function createShortcut(now: () => number = () => performance.now()) {
  let target: string | null = null
  let since = 0
  return {
    aim(next: string | null) {
      if (next === target) return
      target = next
      since = now()
    },
    decision(
      e: Pick<KeyboardEvent, 'key' | 'repeat'>,
      irreversible: boolean,
    ): 'approved' | 'declined' | null {
      if (e.repeat || target === null || now() - since < SETTLE_MS) return null
      const key = e.key.toLowerCase()
      if (key === 'a' && !irreversible) return 'approved'
      return key === 'r' ? 'declined' : null
    },
  }
}
