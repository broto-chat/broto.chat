import type { RollbackSummary as Resumo } from '../../cliente/api'

export function cacheDeResumo() {
  const pedidos = new Map<string, Promise<Resumo | null>>()
  return {
    pega(ws: string, busca: () => Promise<Resumo>, marca: () => unknown) {
      let p = pedidos.get(ws)
      if (!p) {
        p = busca().then(
          (r) => {
            marca()
            return r
          },
          () => {
            pedidos.delete(ws)
            return null
          },
        )
        pedidos.set(ws, p)
      }
      return p
    },
    dispensa(ws: string) {
      pedidos.set(ws, Promise.resolve(null))
    },
  }
}
