import { useSync } from './internal'

export function putStyle(id: string, css: string | null) {
  if (!css || typeof document === 'undefined') return () => {}
  const el = document.createElement('style')
  el.id = id
  el.textContent = css
  document.head.appendChild(el)
  return () => el.remove()
}

export function usePageStyle(id: string, css: string | null) {
  useSync(() => putStyle(id, css), [id, css])
}
