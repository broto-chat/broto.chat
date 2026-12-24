import { useState } from 'react'

export function changed(before: readonly unknown[] | null, now: readonly unknown[]) {
  return !before || before.length !== now.length || now.some((v, i) => !Object.is(v, before[i]))
}

export function useWhenChange(keys: readonly unknown[], f: () => void) {
  const [seenList, setSeenList] = useState<readonly unknown[] | null>(null)
  if (changed(seenList, keys)) {
    setSeenList(keys)
    f()
  }
}
