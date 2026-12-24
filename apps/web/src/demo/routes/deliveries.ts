import { ensure, type RequestRecord, type ResponseRecord } from '../server'
import { deliveries, notify } from '../state'

export function deliveriesRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2, r3, r4] = p.partes
  const b = p.corpo
  switch (r2) {
    case 'entregas':
      if (r3 && r4 === 'fixar') {
        const en = ensure(deliveries.find((x) => x.id === r3))
        en.fixada = Boolean(b.fixada)
        notify({ tipo: 'entrega', entrega: en })
        return [200, en]
      }
      return [
        200,
        [...deliveries]
          .sort((x, y) => Number(y.fixada) - Number(x.fixada) || y.criadoEm - x.criadoEm)
          .slice(0, 100),
      ]
  }
  return undefined
}
