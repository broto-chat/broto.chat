import type { Rodar } from './contratoProjeto'

export const PEDACO_BASE64 = 16_000
const MAX_PEDACOS = 64

export async function leArquivoInteiro(rodar: Rodar, naRaiz: string, caminho: string) {
  let base64 = ''
  for (let i = 0; i < MAX_PEDACOS; i++) {
    const de = i * PEDACO_BASE64 + 1
    const r = await rodar(
      `${naRaiz}cat ${caminho} 2>/dev/null | base64 | tr -d '\\r\\n' | cut -c ${de}-${de + PEDACO_BASE64 - 1}`,
    )
    if (r.codigo !== 0) return { codigo: r.codigo, saida: '', estouro: r.estouro }
    const parte = r.saida.trim()
    base64 += parte
    if (parte.length < PEDACO_BASE64) break
  }
  return { codigo: 0, saida: Buffer.from(base64, 'base64').toString('utf8'), estouro: null }
}
