import { translate } from '@broto/types'

const two = (n: number) => String(n).padStart(2, '0')

export function when(ms: number, now = Date.now()) {
  const d = now - ms
  if (d < 60_000) return translate('time.now')
  if (d < 3_600_000) return translate('time.minutesAgo', { n: Math.floor(d / 60_000) })
  const a = new Date(ms)
  const h = new Date(now)
  if (a.toDateString() === h.toDateString()) return `${two(a.getHours())}:${two(a.getMinutes())}`
  const yesterday = new Date(now - 86_400_000)
  if (a.toDateString() === yesterday.toDateString()) return translate('time.yesterday')
  return translate('time.date', { d: two(a.getDate()), m: two(a.getMonth() + 1) })
}
