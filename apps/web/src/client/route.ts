import { currentPagePath } from '@broto/types'
import { useSyncExternalStore } from 'react'

const memory = import.meta.env.VITE_ROTA === 'memoria'

export const routeFromHash = memory
let current = '/'
const listeners = new Set<() => void>()
const notify = () => {
  for (const o of listeners) o()
}

function normalizeLocation() {
  const here = location.pathname + location.search + location.hash
  const fixed = currentPagePath(here)
  if (fixed !== here) history.replaceState(null, '', fixed)
}

if (!memory && typeof window !== 'undefined') {
  normalizeLocation()
  window.addEventListener('popstate', () => {
    normalizeLocation()
    notify()
  })
}

const currentPath = () => (memory ? current.split('?')[0] || '/' : location.pathname)

export function go(address: string, replace = false) {
  const path = currentPagePath(address)
  if (memory) {
    if (path === current) return
    current = path
    document.documentElement.dataset.rota = path
  } else {
    if (path === location.pathname + location.search) return
    if (replace) history.replaceState(null, '', path)
    else history.pushState(null, '', path)
  }
  notify()
}

export function usePath() {
  return useSyncExternalStore((f) => {
    listeners.add(f)
    return () => listeners.delete(f)
  }, currentPath)
}

export function matches(defaultValue: string, path: string): Record<string, string> | null {
  const p = defaultValue.split('/').filter(Boolean)
  const c = path.split('/').filter(Boolean)
  if (p.length !== c.length) return null
  const r: Record<string, string> = {}
  for (let i = 0; i < p.length; i++) {
    const a = p[i] as string
    const b = c[i] as string
    if (a.startsWith(':')) r[a.slice(1)] = decodeURIComponent(b)
    else if (a !== b) return null
  }
  return r
}
