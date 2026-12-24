import { createHash } from 'node:crypto'
import { htmlForText } from './outsideContent'
import { type NetworkOptions, safeSearch } from './safeDestination'

export type PageCondition = 'appear' | 'disappear' | 'change'

export interface PageTarget {
  url: string
  condicao: PageCondition
  texto?: string
  aCada: number
  hash?: string
  falhas?: number
}

export const MAX_PAGE_FAILURES = 6
export const MIN_PAGE_MINUTES = 5

const normalize = (t: string) => t.toLowerCase().replace(/\s+/g, ' ').trim()

export async function readPage(url: string, network: NetworkOptions, signal?: AbortSignal) {
  const time = AbortSignal.timeout(20_000)
  const r = await safeSearch(
    url,
    { signal: signal ? AbortSignal.any([signal, time]) : time, headers: { 'user-agent': 'broto.chat' } },
    network,
  )
  if (r.status >= 400) throw new Error(`the page answered HTTP ${r.status}`)
  const body = (await r.text()).slice(0, 2_000_000)
  const text = (r.headers.get('content-type') ?? '').includes('html') ? htmlForText(body) : body
  return { texto: text, hash: createHash('sha256').update(normalize(text)).digest('hex') }
}

export function servedCondition(target: PageTarget, reading: { texto: string; hash: string }) {
  if (target.condicao === 'change') return Boolean(target.hash) && target.hash !== reading.hash
  const has = normalize(reading.texto).includes(normalize(target.texto ?? ''))
  return target.condicao === 'appear' ? has : !has
}

export function pageSnippet(text: string, lookup?: string, max = 1200) {
  const clean = text.replace(/\s+/g, ' ').trim()
  const i = lookup ? clean.toLowerCase().indexOf(normalize(lookup)) : -1
  const ini = i < 0 ? 0 : Math.max(0, i - Math.floor(max / 3))
  const t = clean.slice(ini, ini + max)
  return `${ini > 0 ? '…' : ''}${t}${ini + max < clean.length ? '…' : ''}`
}

export function describeCondition(target: Pick<PageTarget, 'condicao' | 'texto'>) {
  if (target.condicao === 'change') return 'when it changes'
  return `when it ${target.condicao === 'appear' ? 'appears' : 'disappears'}: "${target.texto ?? ''}"`
}

export function newHook() {
  const token = Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString('base64url')
  return { token, hash: hookHash(token) }
}
export const hookHash = (token: string) => createHash('sha256').update(token).digest('hex')
