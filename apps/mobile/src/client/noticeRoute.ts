import { currentPagePath } from '@broto/types'

export function noticeRoute(path: unknown): string {
  if (typeof path !== 'string') return '/'
  const current = currentPagePath(path)
  const conversation = current.match(/^\/w\/[\w-]+\/c\/([\w-]+)/)
  if (conversation) return `/conversation/${conversation[1]}`
  if (/^\/w\/[\w-]+\/inbox\b/.test(current)) return '/inbox'
  return '/'
}
