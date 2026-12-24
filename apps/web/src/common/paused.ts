import { type Run, timezoneWhen, whenParts } from '@broto/types'
import { t } from './i18n'

export const paused = (e: Run, now = Date.now()) =>
  e.estado === 'queued' && e.tentarEm !== null && e.tentarEm - now > 60_000

export const willStart = (e: Run, now = Date.now()) => e.estado === 'queued' && !paused(e, now)

export function rollbackWhen(e: Run, timezone: string, now = Date.now()) {
  const when = e.tentarEm ?? now
  const q = timezoneWhen(when, timezone, now)
  return whenParts(when, timezone, now).dia === 'hoje'
    ? t('common.pause.returnsAt', { when: q })
    : t('common.pause.returns', { when: q })
}
