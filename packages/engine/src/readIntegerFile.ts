import type { ProjectContractRun } from './projectContract'

export const BASE64_PIECE = 16_000
const MAX_PIECES = 64

export async function readIntegerFile(execute: ProjectContractRun, inRoot: string, path: string) {
  let base64 = ''
  for (let i = 0; i < MAX_PIECES; i++) {
    const ofOf = i * BASE64_PIECE + 1
    const r = await execute(
      `${inRoot}cat ${path} 2>/dev/null | base64 | tr -d '\\r\\n' | cut -c ${ofOf}-${ofOf + BASE64_PIECE - 1}`,
    )
    if (r.codigo !== 0) return { codigo: r.codigo, saida: '', estouro: r.estouro }
    const part = r.saida.trim()
    base64 += part
    if (part.length < BASE64_PIECE) break
  }
  return { codigo: 0, saida: Buffer.from(base64, 'base64').toString('utf8'), estouro: null }
}
