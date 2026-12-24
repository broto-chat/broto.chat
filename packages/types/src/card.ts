import { HIDDEN } from './recording'
import { redact } from './safeLog'

export const CARD_TYPES = ['tabela', 'resultado_tarefa'] as const
export type CardType = (typeof CARD_TYPES)[number]
export const CARD_ACTIONS = ['abrir', 'aprovar', 'ver_na_tela'] as const
export type CardAction = (typeof CARD_ACTIONS)[number]
export const CARD_ORIGINS = ['pessoa', 'buscado', 'calculado', 'exemplo'] as const
export type CardOrigin = (typeof CARD_ORIGINS)[number]

export const CARD_LIMITS = {
  colunas: 8,
  linhas: 50,
  celula: 500,
  acoes: 8,
  itens: 20,
  titulo: 120,
  bytes: 64 * 1024,
} as const

export interface CardButton {
  acaoId: string
  rotulo: string
  acao: CardAction
  alvo?: string
}

interface Base {
  v: 1
  titulo: string
  origem: CardOrigin
  acoes: CardButton[]
}
export interface TableCard extends Base {
  tipo: 'tabela'
  colunas: string[]
  linhas: string[][]
}
export interface ResultCard extends Base {
  tipo: 'resultado_tarefa'
  resumo: string
  itens: { rotulo: string; valor: string }[]
}
export type Card = TableCard | ResultCard

export type ValidationResult = { ok: true; cartao: Card } | { ok: false; motivo: string }

const CARD = /\b(?:\d[ -]?){13,19}\b/
const LONG_KEY = /\b[A-Za-z0-9_-]{32,}\b/
const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/

export function cardText(v: unknown, max: number): string {
  const raw = typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : ''
  let t = redact(raw)
  if (CARD.test(t) || LONG_KEY.test(t) || JWT.test(t)) t = HIDDEN
  return t.length > max ? t.slice(0, max) : t
}

const hasControlOrSpace = (a: string) =>
  [...a].some((c) => c.charCodeAt(0) <= 0x20 || c.charCodeAt(0) === 0x7f)

const hasSecret = (a: string) =>
  redact(a) !== a || /[A-Za-z0-9_-]{32,}/.test(a) || /eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\./.test(a)

export function allowedAddress(a: string): boolean {
  if (hasControlOrSpace(a) || hasSecret(a)) return false
  if (a.startsWith('/')) return !a.startsWith('//') && !a.includes('\\')
  try {
    const u = new URL(a)
    return u.protocol === 'https:' && !u.username && !u.password
  } catch {
    return false
  }
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

function buttons(v: unknown, newId: () => string): CardButton[] | string {
  if (v === undefined) return []
  if (!Array.isArray(v)) return 'invalid actions'
  if (v.length > CARD_LIMITS.acoes) return 'too many actions'
  const output: CardButton[] = []
  for (const b of v) {
    if (!isObject(b) || !(CARD_ACTIONS as readonly unknown[]).includes(b.acao))
      return 'action not in the allowed set'
    const action = b.acao as CardAction
    const label = cardText(b.rotulo, 60).trim()
    if (!label) return 'action without a label'
    const target = typeof b.alvo === 'string' ? b.alvo.trim().slice(0, 500) : undefined
    if (action === 'abrir' && (!target || !allowedAddress(target))) return 'address not allowed'
    if (action === 'ver_na_tela' && (!target || !target.startsWith('/') || !allowedAddress(target)))
      return 'invalid internal route'
    if (action === 'aprovar' && (!target || !/^[\w-]{1,64}$/.test(target))) return 'approval without a target'
    output.push({ acaoId: newId(), rotulo: label, acao: action, ...(target ? { alvo: target } : {}) })
  }
  return output
}

export function validateCard(
  raw: unknown,
  origin: CardOrigin,
  newId: () => string = () => crypto.randomUUID(),
): ValidationResult {
  if (!isObject(raw)) return { ok: false, motivo: 'invalid card' }
  if (JSON.stringify(raw).length > CARD_LIMITS.bytes) return { ok: false, motivo: 'card too large' }
  if (!(CARD_TYPES as readonly unknown[]).includes(raw.tipo))
    return { ok: false, motivo: 'type not in the catalog' }
  if (raw.v !== undefined && raw.v !== 1) return { ok: false, motivo: 'unknown version' }
  const title = cardText(raw.titulo, CARD_LIMITS.titulo).trim()
  if (!title) return { ok: false, motivo: 'card without a title' }
  const actions = buttons(raw.acoes, newId)
  if (typeof actions === 'string') return { ok: false, motivo: actions }
  const base = { v: 1 as const, titulo: title, origem: origin, acoes: actions }

  if (raw.tipo === 'tabela') {
    const { colunas, linhas } = raw
    if (!Array.isArray(colunas) || !Array.isArray(linhas))
      return { ok: false, motivo: 'tabela sem colunas ou linhas' }
    if (colunas.length === 0 || colunas.length > CARD_LIMITS.colunas)
      return { ok: false, motivo: 'colunas fora do limite' }
    if (linhas.length > CARD_LIMITS.linhas) return { ok: false, motivo: 'linhas demais' }
    const cols = colunas.map((c) => cardText(c, CARD_LIMITS.celula))
    const line: string[][] = []
    for (const l of linhas) {
      if (!Array.isArray(l) || l.length > cols.length) return { ok: false, motivo: 'linha fora das colunas' }
      line.push(cols.map((_, i) => cardText(l[i], CARD_LIMITS.celula)))
    }
    return { ok: true, cartao: { ...base, tipo: 'tabela', colunas: cols, linhas: line } }
  }

  const rawItems = raw.itens === undefined ? [] : raw.itens
  if (!Array.isArray(rawItems) || rawItems.length > CARD_LIMITS.itens)
    return { ok: false, motivo: 'itens fora do limite' }
  const items = rawItems.map((i) => {
    const o = isObject(i) ? i : {}
    return {
      rotulo: cardText(o.rotulo, 120),
      valor: cardText(o.valor, CARD_LIMITS.celula),
    }
  })
  return {
    ok: true,
    cartao: {
      ...base,
      tipo: 'resultado_tarefa',
      resumo: cardText(raw.resumo, CARD_LIMITS.celula),
      itens: items,
    },
  }
}

export interface RecordedCard {
  id: string
  workspaceId: string
  conversaId: string
  mensagemId: string | null
  pessoaId: string
  estado: 'open' | 'resolved' | 'expired'
  cartao: Card
  criadoEm: number
  expiraEm: number
}

export const EXPIRE_CARD_MS = 7 * 24 * 60 * 60 * 1000

export type CardActionResult =
  | { acao: 'abrir'; abrir: string }
  | { acao: 'ver_na_tela'; rota: string }
  | { acao: 'aprovar'; encaminhado: 'aprovacao'; alvo: string }
