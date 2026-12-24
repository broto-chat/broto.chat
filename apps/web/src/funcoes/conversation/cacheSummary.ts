import type { RollbackSummary as Resumo } from '../../cliente/api'

export function summaryCache() {
  const requests = new Map<string, Promise<Resumo | null>>()
  return {
    pega(ws: string, search: () => Promise<Resumo>, mark: () => unknown) {
      let p = requests.get(ws)
      if (!p) {
        p = search().then(
          (r) => {
            mark()
            return r
          },
          () => {
            requests.delete(ws)
            return null
          },
        )
        requests.set(ws, p)
      }
      return p
    },
    dispensa(ws: string) {
      requests.set(ws, Promise.resolve(null))
    },
  }
}
