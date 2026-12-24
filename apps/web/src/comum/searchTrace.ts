import type { Step } from '@broto/types'
import { currentLanguage, plural, t } from './i18n'

type Search = NonNullable<Step['busca']>
type Released = Search['liberadas'][number]

export const MAX_LABELS = 6

export function searchText(b: Search): {
  texto: string
  resultado: string
  vazio: boolean
  variosApps: boolean
} {
  const text = t('common.trace.searched', { query: b.consulta })
  const n = b.liberadas.length
  if (!n) return { texto: text, resultado: t('common.trace.noneFound'), vazio: true, variosApps: false }
  const apps = new Set(b.liberadas.map((f) => f.app))
  const result =
    apps.size === 1
      ? t('common.trace.unlockedOne', { n, app: [...apps][0] ?? '' })
      : t('common.trace.unlockedMany', { n, apps: apps.size })
  return { texto: text, resultado: result, vazio: false, variosApps: apps.size > 1 }
}

export function orderLabels(released: Released[]): Released[] {
  const account = new Map<string, number>()
  for (const f of released) account.set(f.app, (account.get(f.app) ?? 0) + 1)
  const appOrder = [...account.keys()]
  return [...released].sort(
    (a, b) =>
      (account.get(b.app) ?? 0) - (account.get(a.app) ?? 0) ||
      appOrder.indexOf(a.app) - appOrder.indexOf(b.app),
  )
}

export function footerTools(steps: Step[]): string | null {
  const kit = steps.find((p) => p.kit)?.kit
  if (!kit) return null
  const released = new Set(steps.flatMap((p) => p.busca?.liberadas.map((f) => f.nome) ?? []))
  const loaded = kit.carregadas + released.size
  const onDemand = Math.max(0, kit.sobDemanda - released.size)
  if (!loaded && !onDemand) return null
  const loc = currentLanguage()
  const total = plural('common.trace.tools', loaded, { n: loaded.toLocaleString(loc) })
  if (!onDemand) return total
  return t('common.trace.toolsLoaded', {
    tools: plural('common.trace.loadedTools', loaded, { n: loaded.toLocaleString(loc) }),
    onDemand: onDemand.toLocaleString(loc),
  })
}
