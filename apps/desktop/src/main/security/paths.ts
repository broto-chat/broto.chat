import { realpathSync } from 'node:fs'
import { resolve } from 'node:path'

function normaliza(caminho: string): string {
  const absoluto = resolve(caminho)
  try {
    return realpathSync(absoluto)
  } catch {
    return absoluto
  }
}

export function pastaPermitida(caminho: unknown, permitidas: string[]): string | null {
  if (typeof caminho !== 'string' || !caminho || caminho.includes('\0')) return null
  const pedido = normaliza(caminho)
  for (const pasta of permitidas) if (normaliza(pasta) === pedido) return pasta
  return null
}
