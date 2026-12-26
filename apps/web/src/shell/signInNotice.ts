import { serverReason } from '../common/serverReason'

export function signInNotice(search: string, cookies: string) {
  const query = new URLSearchParams(search)
  const code = query.get('erro')
  if (code === null) return null
  query.delete('erro')
  const rest = query.size ? `?${query}` : ''
  return { reason: code === 'failed' ? serverReason(cookies) : '', rest }
}
