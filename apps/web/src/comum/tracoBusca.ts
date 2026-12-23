import type { Passo } from '@broto/tipos'
import { idiomaAtual, plural, t } from './i18n'

type Busca = NonNullable<Passo['busca']>
type Liberada = Busca['liberadas'][number]

export const MAX_ETIQUETAS = 6

export function textoDaBusca(b: Busca): {
  texto: string
  resultado: string
  vazio: boolean
  variosApps: boolean
} {
  const texto = t('common.trace.searched', { query: b.consulta })
  const n = b.liberadas.length
  if (!n) return { texto, resultado: t('common.trace.noneFound'), vazio: true, variosApps: false }
  const apps = new Set(b.liberadas.map((f) => f.app))
  const resultado =
    apps.size === 1
      ? t('common.trace.unlockedOne', { n, app: [...apps][0] ?? '' })
      : t('common.trace.unlockedMany', { n, apps: apps.size })
  return { texto, resultado, vazio: false, variosApps: apps.size > 1 }
}

export function etiquetasEmOrdem(liberadas: Liberada[]): Liberada[] {
  const conta = new Map<string, number>()
  for (const f of liberadas) conta.set(f.app, (conta.get(f.app) ?? 0) + 1)
  const ordemApp = [...conta.keys()]
  return [...liberadas].sort(
    (a, b) =>
      (conta.get(b.app) ?? 0) - (conta.get(a.app) ?? 0) || ordemApp.indexOf(a.app) - ordemApp.indexOf(b.app),
  )
}

export function ferramentasDoRodape(passos: Passo[]): string | null {
  const kit = passos.find((p) => p.kit)?.kit
  if (!kit) return null
  const liberadas = new Set(passos.flatMap((p) => p.busca?.liberadas.map((f) => f.nome) ?? []))
  const carregadas = kit.carregadas + liberadas.size
  const sobDemanda = Math.max(0, kit.sobDemanda - liberadas.size)
  if (!carregadas && !sobDemanda) return null
  const loc = idiomaAtual()
  const total = plural('common.trace.tools', carregadas, { n: carregadas.toLocaleString(loc) })
  if (!sobDemanda) return total
  return t('common.trace.toolsLoaded', {
    tools: plural('common.trace.loadedTools', carregadas, { n: carregadas.toLocaleString(loc) }),
    onDemand: sobDemanda.toLocaleString(loc),
  })
}
