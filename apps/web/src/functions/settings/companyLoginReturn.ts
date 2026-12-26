const REASON_LIMIT = 300

export function loginReturn(search: string) {
  const query = new URLSearchParams(search)
  const login = query.get('login')
  if (login !== 'connected' && login !== 'failed') return null
  const reason = (query.get('reason') ?? '').slice(0, REASON_LIMIT)
  query.delete('login')
  query.delete('reason')
  const rest = query.size ? `?${query}` : ''
  return { ok: login === 'connected', reason, rest }
}
