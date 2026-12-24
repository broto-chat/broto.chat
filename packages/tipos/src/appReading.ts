import type { AppTool, Connection } from './apps'
import { APPS_CATALOG } from './appsCatalog'

export function officialApp(c: Pick<Connection, 'app' | 'url' | 'transporte' | 'autenticacao'>): boolean {
  if (c.autenticacao === 'github-app') return true
  if (c.transporte !== 'http' || c.app === 'mcp') return false
  const cat = APPS_CATALOG.find((x) => x.id === c.app)
  if (!cat || cat.transporte !== 'http') return false
  try {
    const a = new URL(c.url)
    const supplierOrigins = [cat.url, ...(cat.enderecos ?? []).map((e) => e.url)].map(
      (u) => new URL(u).origin,
    )
    return a.protocol === 'https:' && supplierOrigins.includes(a.origin)
  } catch {
    return false
  }
}

export function validReading(c: Connection, t: AppTool): boolean {
  if (t.leituraDaPessoa === false || !t.impressao) return false
  if (t.leituraDaPessoa && !t.alterada) return true
  return officialApp(c) && t.soLeitura && !t.destrutiva && !t.alterada
}
