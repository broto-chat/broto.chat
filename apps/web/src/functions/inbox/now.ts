import type { Run } from '@broto/types'

export const SEEN_NOW = 3

export function seenNow(active: Run[], everything: boolean, max = SEEN_NOW) {
  const order = [...active].sort(
    (a, b) => Number(a.estado === 'queued') - Number(b.estado === 'queued') || a.criadoEm - b.criadoEm,
  )
  const list = everything ? order : order.slice(0, max)
  return {
    lista: list,
    escondidas: order.length - list.length,
    naFila: order.filter((e) => e.estado === 'queued').length,
  }
}
