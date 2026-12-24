import { useState } from 'react'

export function usePreference<T>(key: string, initial: T): [T, (v: T | ((x: T) => T)) => void] {
  const [v, setV] = useState<T>(() => {
    try {
      const s = localStorage.getItem(`broto:${key}`)
      return s === null ? initial : (JSON.parse(s) as T)
    } catch {
      return initial
    }
  })
  const change = (x: T | ((y: T) => T)) =>
    setV((current) => {
      const fresh = typeof x === 'function' ? (x as (y: T) => T)(current) : x
      try {
        localStorage.setItem(`broto:${key}`, JSON.stringify(fresh))
      } catch {}
      return fresh
    })
  return [v, change]
}
