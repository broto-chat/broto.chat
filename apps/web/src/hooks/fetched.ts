import { useState } from 'react'
import { type LoadOptions, useLoad } from './load'

export function useFetched<T>(
  fetch: () => Promise<T>,
  keys: readonly (string | number | null)[],
  options?: LoadOptions,
) {
  const key = JSON.stringify(keys)
  const [attempt, setAttempt] = useState(0)
  const [result, setResult] = useState<{ key: string; data?: T; failed?: boolean }>({ key })
  useLoad(
    (alive) =>
      fetch().then(
        (data) => {
          if (alive()) setResult({ key, data })
        },
        () => {
          if (alive()) setResult((r) => (r.key === key && r.data !== undefined ? r : { key, failed: true }))
        },
      ),
    [key, attempt],
    options,
  )
  const current = result.key === key ? result : null
  return {
    change: (next: (data: T) => T) =>
      setResult((r) => (r.data === undefined ? r : { ...r, data: next(r.data) })),
    data: current?.data,
    failed: current?.failed ?? false,
    retry: () => {
      setResult({ key })
      setAttempt((n) => n + 1)
    },
  }
}
