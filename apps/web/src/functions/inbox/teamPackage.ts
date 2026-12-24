import { screenLocale } from '@broto/types'
import { when } from '../../primitives/base'

export function timeShort(at: number, now = Date.now()) {
  const s = Math.max(0, (now - at) / 1000)
  const unit = (n: number, unit: 'minute' | 'hour' | 'day', unitDisplay: 'short' | 'long') =>
    new Intl.NumberFormat(screenLocale(), { style: 'unit', unit, unitDisplay }).format(n)
  if (s < 3600) return unit(Math.max(1, Math.round(s / 60)), 'minute', 'short')
  if (s < 86400) return unit(Math.round(s / 3600), 'hour', 'short')
  const days = Math.round(s / 86400)
  if (days === 1) return new Intl.RelativeTimeFormat(screenLocale(), { numeric: 'auto' }).format(-1, 'day')
  return unit(days, 'day', 'long')
}

export function has(at: number) {
  const s = (Date.now() - at) / 1000
  if (s < 45) return when(at)
  const rtf = new Intl.RelativeTimeFormat(screenLocale(), { style: 'short', numeric: 'auto' })
  if (s < 3600) return rtf.format(-Math.round(s / 60), 'minute')
  if (s < 86400) return rtf.format(-Math.round(s / 3600), 'hour')
  return rtf.format(-Math.round(s / 86400), 'day')
}
