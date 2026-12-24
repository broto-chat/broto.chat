import type { AppFunction, FunctionRoute, RouteParams } from '../functions/appFunction'

export type Match = (defaultValue: string, path: string) => Record<string, string> | null

const parameters = (defaultValue: string) => defaultValue.split('/').filter((s) => s.startsWith(':')).length

export function orderRoutes(functions: AppFunction[]): FunctionRoute[] {
  return functions
    .flatMap((f) => f.rotas)
    .map((r, i) => ({ r, i }))
    .sort((a, b) => parameters(a.r.padrao) - parameters(b.r.padrao) || a.i - b.i)
    .map(({ r }) => r)
}

export function findRoute(
  routes: FunctionRoute[],
  route: string,
  matches: Match,
): { rota: FunctionRoute; p: RouteParams } | undefined {
  for (const r of routes) {
    const p = matches(r.padrao, route)
    if (p) return { rota: r, p }
  }
  const start = routes.find((r) => r.padrao === '/')
  return start ? { rota: start, p: {} } : undefined
}

export function pageOf(functions: AppFunction[], route: string): string {
  const pages = functions.flatMap((f) => f.paginas)
  const exact = pages.find((p) => p.exatas?.includes(route))
  if (exact) return exact.nome
  let best: { nome: string; tamanho: number } | undefined
  for (const p of pages)
    for (const prefix of p.prefixos ?? [])
      if (route.startsWith(prefix) && prefix.length > (best?.tamanho ?? -1))
        best = { nome: p.nome, tamanho: prefix.length }
  return best?.nome ?? 'inicio'
}
