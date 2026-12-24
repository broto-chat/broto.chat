import { screenLocale, translate } from './i18n'

const DEFAULT_TIMEZONE = 'America/Sao_Paulo'

function format(ms: number, timezone: string, o: Intl.DateTimeFormatOptions) {
  try {
    return new Intl.DateTimeFormat(screenLocale(), { ...o, timeZone: timezone || DEFAULT_TIMEZONE }).format(
      new Date(ms),
    )
  } catch {
    return new Intl.DateTimeFormat(screenLocale(), { ...o, timeZone: DEFAULT_TIMEZONE }).format(new Date(ms))
  }
}

export const timezoneHour = (ms: number, timezone: string) =>
  format(ms, timezone, { hour: '2-digit', minute: '2-digit' })

export const dateTimeInTimezone = (ms: number, timezone: string) =>
  format(ms, timezone, { dateStyle: 'short', timeStyle: 'short' })

export const dateInTimezone = (ms: number, timezone: string) => format(ms, timezone, { dateStyle: 'short' })

export const nowByLong = (ms: number, timezone: string) =>
  format(ms, timezone, { dateStyle: 'full', timeStyle: 'short' })

export type TimezoneWhen = { dia: 'hoje' | 'amanha' | 'outro'; hora: string; data: string }

export function whenParts(ms: number, timezone: string, now = Date.now()): TimezoneWhen {
  const day = (t: number) => format(t, timezone, { year: 'numeric', month: '2-digit', day: '2-digit' })
  const hour = timezoneHour(ms, timezone)
  const data = format(ms, timezone, { day: '2-digit', month: '2-digit' })
  if (day(ms) === day(now)) return { dia: 'hoje', hora: hour, data }
  if (day(ms) === day(now + 24 * 3_600_000)) return { dia: 'amanha', hora: hour, data }
  return { dia: 'outro', hora: hour, data }
}

export function timezoneWhen(ms: number, timezone: string, now = Date.now()) {
  const q = whenParts(ms, timezone, now)
  if (q.dia === 'hoje') return q.hora
  if (q.dia === 'amanha') return translate('time.tomorrowAt', { time: q.hora })
  return translate('time.dateAt', { date: q.data, time: q.hora })
}
