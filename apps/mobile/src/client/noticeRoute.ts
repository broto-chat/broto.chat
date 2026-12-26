export function noticeRoute(path: unknown): string {
  if (typeof path !== 'string') return '/'
  const conversation = path.match(/^\/w\/[\w-]+\/c\/([\w-]+)/)
  if (conversation) return `/conversa/${conversation[1]}`
  if (/^\/w\/[\w-]+\/caixa\b/.test(path)) return '/caixa'
  return '/'
}
