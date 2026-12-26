const REASON_LIMIT = 300

const COOKIE = 'broto_link_error'

export const forgetServerReason = `${COOKIE}=; path=/; max-age=0`

export const serverReason = (cookies: string) => {
  const found = cookies.split('; ').find((c) => c.startsWith(`${COOKIE}=`))
  try {
    return decodeURIComponent(found?.slice(COOKIE.length + 1) ?? '').slice(0, REASON_LIMIT)
  } catch {
    return ''
  }
}
