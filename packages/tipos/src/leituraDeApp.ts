import type { Conexao, FerramentaApp } from './apps'
import { CATALOGO_APPS } from './catalogoApps'

export function appOficial(c: Pick<Conexao, 'app' | 'url' | 'transporte' | 'autenticacao'>): boolean {
  if (c.autenticacao === 'github-app') return true
  if (c.transporte !== 'http' || c.app === 'mcp') return false
  const cat = CATALOGO_APPS.find((x) => x.id === c.app)
  if (!cat || cat.transporte !== 'http') return false
  try {
    const a = new URL(c.url)
    const origensDoFornecedor = [cat.url, ...(cat.enderecos ?? []).map((e) => e.url)].map(
      (u) => new URL(u).origin,
    )
    return a.protocol === 'https:' && origensDoFornecedor.includes(a.origin)
  } catch {
    return false
  }
}

export function valeLeitura(c: Conexao, t: FerramentaApp): boolean {
  if (t.leituraDaPessoa === false || !t.impressao) return false
  if (t.leituraDaPessoa && !t.alterada) return true
  return appOficial(c) && t.soLeitura && !t.destrutiva && !t.alterada
}
