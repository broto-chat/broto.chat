import { clamp, curvas } from './motor/base'
import type { Olhar } from './motor/motor'

export const GUINADA_PONTEIRO = 0.55
export const ARFAGEM_PONTEIRO = 0.38

export function alvoDoPonteiro(nx: number, ny: number): Olhar {
  const f = (v: number) => Math.sign(v) * curvas.suave(clamp(Math.abs(v) * 1.25))
  return { guinada: f(nx) * GUINADA_PONTEIRO, arfagem: f(ny) * ARFAGEM_PONTEIRO }
}

export const OLHARES_POR_NOME: Record<string, [number, number]> = {
  cima: [0, -0.9],
  baixo: [0, 0.9],
  esquerda: [-0.9, 0.05],
  direita: [0.9, 0.05],
  frente: [0, 0],
}

export function olharParado(v: string | undefined | null): Olhar | null {
  if (!v) return null
  const par =
    OLHARES_POR_NOME[v] ??
    v
      .split(',')
      .map(Number)
      .filter((n) => Number.isFinite(n))
  if (par.length !== 2) return null
  return alvoDoPonteiro(par[0] as number, par[1] as number)
}
