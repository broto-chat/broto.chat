import { AREAS } from '../rotas/indice'
import type { RouteContext } from './context'

type Devolvido<A> = A extends (ctx: RouteContext) => infer R ? (R extends object ? R : never) : never

type Intersection<U> = (U extends unknown ? (x: U) => void : never) extends (x: infer I) => void ? I : never

export type MergedAreas = Intersection<Devolvido<(typeof AREAS)[number]>>

export function registerRoutes(ctx: RouteContext): MergedAreas {
  const merged = {}
  for (const area of AREAS) Object.assign(merged, area(ctx))
  return merged as MergedAreas
}
