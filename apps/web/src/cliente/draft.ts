import { screenLocale, translate } from '@broto/types'

export interface Armazem {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export interface ChaveRascunho {
  pessoa: string
  ws: string
  conversa: string
  thread: string | null
}

export interface Draft {
  texto: string
  em: number
}

export const STORAGE_KEY = 'broto:rascunhos:v1'
export const WAIT_MS = 400
export const EXPIRE_MS = 30 * 864e5
export const MAXIMUM = 100
export const WITHOUT_NOTICE_MS = 3_600_000

type Mapa = Record<string, Draft>

export const keyOf = (c: ChaveRascunho) => JSON.stringify([c.pessoa, c.ws, c.conversa, c.thread ?? ''])

function parts(k: string): [string, string, string, string] | null {
  try {
    const p = JSON.parse(k)
    return Array.isArray(p) && p.length === 4 ? (p as [string, string, string, string]) : null
  } catch {
    return null
  }
}

export function readAll(arm: Armazem, now: number): Mapa {
  let raw: unknown
  try {
    raw = JSON.parse(arm.getItem(STORAGE_KEY) ?? '{}')
  } catch {
    return {}
  }
  if (!raw || typeof raw !== 'object') return {}
  const stays: Mapa = {}
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const r = v as Partial<Draft> | null
    if (!r || typeof r.texto !== 'string' || typeof r.em !== 'number') continue
    if (!r.texto.trim() || now - r.em > EXPIRE_MS) continue
    stays[k] = { texto: r.texto, em: r.em }
  }
  return stays
}

function record(arm: Armazem, m: Mapa) {
  const order = Object.entries(m)
    .sort((a, b) => b[1].em - a[1].em)
    .slice(0, MAXIMUM)
  try {
    if (order.length) arm.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(order)))
    else arm.removeItem(STORAGE_KEY)
  } catch {}
}

export function abre(arm: Armazem, c: ChaveRascunho, now: number): Draft | null {
  return readAll(arm, now)[keyOf(c)] ?? null
}

export function guarda(arm: Armazem, c: ChaveRascunho, text: string, now: number) {
  const m = readAll(arm, now)
  const k = keyOf(c)
  if (text.trim()) m[k] = { texto: text, em: now }
  else delete m[k]
  record(arm, m)
}

export function apaga(arm: Armazem, c: ChaveRascunho, now: number) {
  guarda(arm, c, '', now)
}

function deleteWhere(arm: Armazem, now: number, exit: (p: [string, string, string, string]) => boolean) {
  const m = readAll(arm, now)
  for (const k of Object.keys(m)) {
    const p = parts(k)
    if (!p || exit(p)) delete m[k]
  }
  record(arm, m)
}

export const apagaDaConta = (arm: Armazem, person: string, now: number) =>
  deleteWhere(arm, now, (p) => p[0] === person)

export const apagaDaConversa = (arm: Armazem, ws: string, conversation: string, now: number) =>
  deleteWhere(arm, now, (p) => p[1] === ws && p[2] === conversation)

export const podaSemAcesso = (
  arm: Armazem,
  person: string,
  ws: string,
  visible: ReadonlySet<string>,
  now: number,
) => deleteWhere(arm, now, (p) => p[0] === person && p[1] === ws && !visible.has(p[2]))

export function daLista(arm: Armazem, person: string, ws: string, now: number): Map<string, string> {
  const r = new Map<string, string>()
  for (const [k, v] of Object.entries(readAll(arm, now))) {
    const p = parts(k)
    if (p && p[0] === person && p[1] === ws && !p[3]) r.set(p[2], v.texto.replace(/\s+/g, ' ').trim())
  }
  return r
}

export function trocaDeConversa(
  arm: Armazem,
  from: ChaveRascunho | null,
  textOf: string,
  target: ChaveRascunho,
  now: number,
): Draft | null {
  if (from && keyOf(from) !== keyOf(target)) guarda(arm, from, textOf, now)
  return abre(arm, target, now)
}

const twoDigits = (n: number) => String(n).padStart(2, '0')

export function wasWhen(at: number, now: number): string | null {
  if (now - at < WITHOUT_NOTICE_MS) return null
  const d = new Date(at)
  const h = new Date(now)
  const hour = `${twoDigits(d.getHours())}:${twoDigits(d.getMinutes())}`
  const days = Math.round(
    (new Date(h.getFullYear(), h.getMonth(), h.getDate()).getTime() -
      new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) /
      864e5,
  )
  const day =
    days <= 0
      ? translate('client.draft.today')
      : days === 1
        ? translate('client.draft.yesterday')
        : days < 7
          ? d.toLocaleDateString(screenLocale(), { weekday: 'long' })
          : d.toLocaleDateString(screenLocale(), { day: 'numeric', month: 'short' }).replace('.', '')
  return translate('client.draft.from', { day: day, time: hour })
}
