import { screenLocale } from '@broto/types'
import { quando } from '../../primitivas/base'

export function curto(em: number, agora = Date.now()) {
  const s = Math.max(0, (agora - em) / 1000)
  const unidade = (n: number, unit: 'minute' | 'hour' | 'day', unitDisplay: 'short' | 'long') =>
    new Intl.NumberFormat(screenLocale(), { style: 'unit', unit, unitDisplay }).format(n)
  if (s < 3600) return unidade(Math.max(1, Math.round(s / 60)), 'minute', 'short')
  if (s < 86400) return unidade(Math.round(s / 3600), 'hour', 'short')
  const dias = Math.round(s / 86400)
  if (dias === 1) return new Intl.RelativeTimeFormat(screenLocale(), { numeric: 'auto' }).format(-1, 'day')
  return unidade(dias, 'day', 'long')
}

export function ha(em: number) {
  const s = (Date.now() - em) / 1000
  if (s < 45) return quando(em)
  const rtf = new Intl.RelativeTimeFormat(screenLocale(), { style: 'short', numeric: 'auto' })
  if (s < 3600) return rtf.format(-Math.round(s / 60), 'minute')
  if (s < 86400) return rtf.format(-Math.round(s / 3600), 'hour')
  return rtf.format(-Math.round(s / 86400), 'day')
}
