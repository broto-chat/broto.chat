import { createHash } from 'node:crypto'
import { htmlParaTexto } from './conteudoDeFora'
import { buscaSegura, type OpcoesRede } from './destinoSeguro'

export type CondicaoPagina = 'appear' | 'disappear' | 'change'

export interface AlvoPagina {
  url: string
  condicao: CondicaoPagina
  texto?: string
  aCada: number
  hash?: string
  falhas?: number
}

export const MAX_FALHAS_PAGINA = 6
export const MIN_MINUTOS_PAGINA = 5

const normaliza = (t: string) => t.toLowerCase().replace(/\s+/g, ' ').trim()

export async function lePagina(url: string, rede: OpcoesRede, sinal?: AbortSignal) {
  const tempo = AbortSignal.timeout(20_000)
  const r = await buscaSegura(
    url,
    { signal: sinal ? AbortSignal.any([sinal, tempo]) : tempo, headers: { 'user-agent': 'broto.chat' } },
    rede,
  )
  if (r.status >= 400) throw new Error(`the page answered HTTP ${r.status}`)
  const corpo = (await r.text()).slice(0, 2_000_000)
  const texto = (r.headers.get('content-type') ?? '').includes('html') ? htmlParaTexto(corpo) : corpo
  return { texto, hash: createHash('sha256').update(normaliza(texto)).digest('hex') }
}

export function condicaoAtendida(alvo: AlvoPagina, leitura: { texto: string; hash: string }) {
  if (alvo.condicao === 'change') return Boolean(alvo.hash) && alvo.hash !== leitura.hash
  const tem = normaliza(leitura.texto).includes(normaliza(alvo.texto ?? ''))
  return alvo.condicao === 'appear' ? tem : !tem
}

export function trechoDaPagina(texto: string, procura?: string, max = 1200) {
  const limpo = texto.replace(/\s+/g, ' ').trim()
  const i = procura ? limpo.toLowerCase().indexOf(normaliza(procura)) : -1
  const ini = i < 0 ? 0 : Math.max(0, i - Math.floor(max / 3))
  const t = limpo.slice(ini, ini + max)
  return `${ini > 0 ? '…' : ''}${t}${ini + max < limpo.length ? '…' : ''}`
}

export function descreveCondicao(alvo: Pick<AlvoPagina, 'condicao' | 'texto'>) {
  if (alvo.condicao === 'change') return 'when it changes'
  return `when it ${alvo.condicao === 'appear' ? 'appears' : 'disappears'}: "${alvo.texto ?? ''}"`
}

export function novoGancho() {
  const token = Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString('base64url')
  return { token, hash: hashDoGancho(token) }
}
export const hashDoGancho = (token: string) => createHash('sha256').update(token).digest('hex')
