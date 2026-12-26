const REASON_LIMIT = 300

const COOKIE = 'broto_link_error'

export const forgetLoginReason = `${COOKIE}=; path=/; max-age=0`

const reasonIn = (cookies: string) => {
  const found = cookies.split('; ').find((c) => c.startsWith(`${COOKIE}=`))
  try {
    return decodeURIComponent(found?.slice(COOKIE.length + 1) ?? '')
  } catch {
    return ''
  }
}

export function loginReturn(search: string, cookies: string) {
  const query = new URLSearchParams(search)
  const login = query.get('login')
  if (login !== 'connected' && login !== 'failed') return null
  const reason = login === 'failed' ? reasonIn(cookies).slice(0, REASON_LIMIT) : ''
  query.delete('login')
  const rest = query.size ? `?${query}` : ''
  return { ok: login === 'connected', reason, rest }
}
