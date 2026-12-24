import type { UsageSummary } from '@broto/types'
import { currentLanguage, t } from '../../../comum/i18n'

export function linhaDeUso(r: UsageSummary | undefined, quando: (t: number) => string): string {
  if (!r?.ultimo) return t('settings.apps.usage.none')
  const partes = [t('settings.apps.usage.used', { quando: quando(r.ultimo) })]
  if (r.usos)
    partes.push(
      t(r.usos === 1 ? 'settings.apps.usage.calls.one' : 'settings.apps.usage.calls.other', { n: r.usos }),
    )
  if (r.falhas)
    partes.push(
      t(r.falhas === 1 ? 'settings.apps.usage.failed.one' : 'settings.apps.usage.failed.other', {
        n: r.falhas,
      }),
    )
  return partes.join(' · ')
}

export function falhandoMuito(r: UsageSummary | undefined): boolean {
  return !!r && r.falhas >= 2 && r.falhas * 2 >= r.usos
}

export function duracao(ms: number): string {
  if (ms < 1000) return `${ms} ms`
  if (ms < 10_000)
    return `${(ms / 1000).toLocaleString(currentLanguage(), { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`
  if (ms < 120_000) return `${Math.round(ms / 1000)} s`
  return `${Math.round(ms / 60_000)} min`
}
