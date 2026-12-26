import { serverReason } from '../../common/serverReason'

export function loginReturn(search: string, cookies: string) {
  const query = new URLSearchParams(search)
  const login = query.get('login')
  if (login !== 'connected' && login !== 'failed') return null
  const reason = login === 'failed' ? serverReason(cookies) : ''
  query.delete('login')
  const rest = query.size ? `?${query}` : ''
  return { ok: login === 'connected', reason, rest }
}
