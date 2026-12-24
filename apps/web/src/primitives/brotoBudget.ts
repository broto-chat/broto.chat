export const MAX_ALIVE = 6

export interface LifeRequest {
  visivel: boolean
  interativo: boolean
  reagindo: boolean
  ocupado: boolean
  tamanho: number
}

export const requestWeight = (p: LifeRequest) =>
  (p.interativo ? 1000 : 0) + (p.reagindo ? 500 : 0) + (p.ocupado ? 100 : 0) + p.tamanho

export function chooseAlive<K>(
  requests: Map<K, LifeRequest>,
  max = MAX_ALIVE,
  before: Set<K> = new Set(),
): Set<K> {
  const list = [...requests].filter(([, p]) => p.visivel)
  list.sort(
    ([ka, a], [kb, b]) =>
      requestWeight(b) - requestWeight(a) || Number(before.has(kb)) - Number(before.has(ka)),
  )
  return new Set(list.slice(0, max).map(([k]) => k))
}

export function createBudget(max = MAX_ALIVE) {
  const requests = new Map<symbol, LifeRequest>()
  const listeners = new Map<symbol, (vivo: boolean) => void>()
  let alive = new Set<symbol>()
  let scheduled = false
  const recalculate = () => {
    scheduled = false
    const fresh = chooseAlive(requests, max, alive)
    for (const [k, f] of listeners) if (fresh.has(k) !== alive.has(k)) f(fresh.has(k))
    alive = fresh
  }
  const schedule = () => {
    if (scheduled) return
    scheduled = true
    queueMicrotask(recalculate)
  }
  return {
    entra(request: LifeRequest, onChange: (vivo: boolean) => void) {
      const k = Symbol('broto')
      requests.set(k, request)
      listeners.set(k, onChange)
      schedule()
      return {
        muda(p: Partial<LifeRequest>) {
          const current = requests.get(k)
          if (!current) return
          const fresh = { ...current, ...p }
          if (Object.entries(fresh).every(([c, v]) => current[c as keyof LifeRequest] === v)) return
          requests.set(k, fresh)
          schedule()
        },
        sai() {
          requests.delete(k)
          listeners.delete(k)
          alive.delete(k)
          schedule()
        },
        vivo: () => alive.has(k),
      }
    },
    recalcula: recalculate,
  }
}
