import { DEFAULT_PREFERENCES, type Preferences } from '@broto/tipos'
import type { Pedido, Resposta } from '../servidor'

let preferencias: Preferences = structuredClone(DEFAULT_PREFERENCES)

export function rotas(p: Pedido): Resposta | undefined {
  const [, , r2] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'preferencias':
      if (m === 'PUT') preferencias = b as unknown as Preferences
      return [200, preferencias]
  }
  return undefined
}
