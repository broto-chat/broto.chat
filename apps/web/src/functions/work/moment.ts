import { currentLanguage, t } from '../../common/i18n'
import { baseHour, when } from '../../primitives/base'

const DAY = 86_400_000
const start = (ts: number) => new Date(ts).setHours(0, 0, 0, 0)

function dayName(ts: number) {
  const days = Math.round((start(ts) - start(Date.now())) / DAY)
  if (days === 0) return t('work.task.today')
  if (days === 1) return t('work.task.tomorrow')
  if (days === -1) return t('work.routines.yesterday')
  const data = new Date(ts)
  if (Math.abs(days) < 7) return data.toLocaleDateString(currentLanguage(), { weekday: 'long' }).split('-')[0]
  return data.toLocaleDateString(currentLanguage(), { day: 'numeric', month: 'short' }).replace('.', '')
}

export const nextTime = (ts: number) =>
  t('work.routines.nextAt', { day: dayName(ts) ?? '', time: baseHour(ts) })

export function lastTime(ts: number) {
  const days = Math.round((start(Date.now()) - start(ts)) / DAY)
  const recent = Date.now() - ts < 12 * 3_600_000
  if (recent || days > 1) return t('work.routines.ranAgo', { when: when(ts) })
  return t('work.routines.ranAt', { day: dayName(ts) ?? '', time: baseHour(ts) })
}
