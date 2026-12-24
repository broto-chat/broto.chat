import { translate } from '@broto/tipos'

const dois = (n: number) => String(n).padStart(2, '0')

export function quando(ms: number, agora = Date.now()) {
  const d = agora - ms
  if (d < 60_000) return translate('time.now')
  if (d < 3_600_000) return translate('time.minutesAgo', { n: Math.floor(d / 60_000) })
  const a = new Date(ms)
  const h = new Date(agora)
  if (a.toDateString() === h.toDateString()) return `${dois(a.getHours())}:${dois(a.getMinutes())}`
  const ontem = new Date(agora - 86_400_000)
  if (a.toDateString() === ontem.toDateString()) return translate('time.yesterday')
  return translate('time.date', { d: dois(a.getDate()), m: dois(a.getMonth() + 1) })
}
