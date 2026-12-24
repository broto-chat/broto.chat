import { clamp, curves } from './engine/base'
import type { Look } from './engine/engine'

export const POINTER_YAW = 0.55
export const POINTER_PITCH = 0.38

export function pointerTarget(nx: number, ny: number): Look {
  const f = (v: number) => Math.sign(v) * curves.suave(clamp(Math.abs(v) * 1.25))
  return { guinada: f(nx) * POINTER_YAW, arfagem: f(ny) * POINTER_PITCH }
}

export const LOOKS_BY_NAME: Record<string, [number, number]> = {
  cima: [0, -0.9],
  baixo: [0, 0.9],
  esquerda: [-0.9, 0.05],
  direita: [0.9, 0.05],
  frente: [0, 0],
}

export function stoppedLook(v: string | undefined | null): Look | null {
  if (!v) return null
  const pair =
    LOOKS_BY_NAME[v] ??
    v
      .split(',')
      .map(Number)
      .filter((n) => Number.isFinite(n))
  if (pair.length !== 2) return null
  return pointerTarget(pair[0] as number, pair[1] as number)
}
