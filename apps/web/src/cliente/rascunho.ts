import { screenLocale, translate } from '@broto/types'

export interface Armazem {
  getItem(chave: string): string | null
  setItem(chave: string, valor: string): void
  removeItem(chave: string): void
}

export interface ChaveRascunho {
  pessoa: string
  ws: string
  conversa: string
  thread: string | null
}

export interface Rascunho {
  texto: string
  em: number
}

export const CHAVE_ARMAZEM = 'broto:rascunhos:v1'
export const ESPERA_MS = 400
export const EXPIRA_MS = 30 * 864e5
export const MAXIMO = 100
export const SEM_AVISO_MS = 3_600_000

type Mapa = Record<string, Rascunho>

export const chaveDe = (c: ChaveRascunho) => JSON.stringify([c.pessoa, c.ws, c.conversa, c.thread ?? ''])

function partes(k: string): [string, string, string, string] | null {
  try {
    const p = JSON.parse(k)
    return Array.isArray(p) && p.length === 4 ? (p as [string, string, string, string]) : null
  } catch {
    return null
  }
}

export function leTodos(arm: Armazem, agora: number): Mapa {
  let bruto: unknown
  try {
    bruto = JSON.parse(arm.getItem(CHAVE_ARMAZEM) ?? '{}')
  } catch {
    return {}
  }
  if (!bruto || typeof bruto !== 'object') return {}
  const fica: Mapa = {}
  for (const [k, v] of Object.entries(bruto as Record<string, unknown>)) {
    const r = v as Partial<Rascunho> | null
    if (!r || typeof r.texto !== 'string' || typeof r.em !== 'number') continue
    if (!r.texto.trim() || agora - r.em > EXPIRA_MS) continue
    fica[k] = { texto: r.texto, em: r.em }
  }
  return fica
}

function grava(arm: Armazem, m: Mapa) {
  const ordem = Object.entries(m)
    .sort((a, b) => b[1].em - a[1].em)
    .slice(0, MAXIMO)
  try {
    if (ordem.length) arm.setItem(CHAVE_ARMAZEM, JSON.stringify(Object.fromEntries(ordem)))
    else arm.removeItem(CHAVE_ARMAZEM)
  } catch {}
}

export function abre(arm: Armazem, c: ChaveRascunho, agora: number): Rascunho | null {
  return leTodos(arm, agora)[chaveDe(c)] ?? null
}

export function guarda(arm: Armazem, c: ChaveRascunho, texto: string, agora: number) {
  const m = leTodos(arm, agora)
  const k = chaveDe(c)
  if (texto.trim()) m[k] = { texto, em: agora }
  else delete m[k]
  grava(arm, m)
}

export function apaga(arm: Armazem, c: ChaveRascunho, agora: number) {
  guarda(arm, c, '', agora)
}

function apagaOnde(arm: Armazem, agora: number, sai: (p: [string, string, string, string]) => boolean) {
  const m = leTodos(arm, agora)
  for (const k of Object.keys(m)) {
    const p = partes(k)
    if (!p || sai(p)) delete m[k]
  }
  grava(arm, m)
}

export const apagaDaConta = (arm: Armazem, pessoa: string, agora: number) =>
  apagaOnde(arm, agora, (p) => p[0] === pessoa)

export const apagaDaConversa = (arm: Armazem, ws: string, conversa: string, agora: number) =>
  apagaOnde(arm, agora, (p) => p[1] === ws && p[2] === conversa)

export const podaSemAcesso = (
  arm: Armazem,
  pessoa: string,
  ws: string,
  visiveis: ReadonlySet<string>,
  agora: number,
) => apagaOnde(arm, agora, (p) => p[0] === pessoa && p[1] === ws && !visiveis.has(p[2]))

export function daLista(arm: Armazem, pessoa: string, ws: string, agora: number): Map<string, string> {
  const r = new Map<string, string>()
  for (const [k, v] of Object.entries(leTodos(arm, agora))) {
    const p = partes(k)
    if (p && p[0] === pessoa && p[1] === ws && !p[3]) r.set(p[2], v.texto.replace(/\s+/g, ' ').trim())
  }
  return r
}

export function trocaDeConversa(
  arm: Armazem,
  de: ChaveRascunho | null,
  textoDe: string,
  para: ChaveRascunho,
  agora: number,
): Rascunho | null {
  if (de && chaveDe(de) !== chaveDe(para)) guarda(arm, de, textoDe, agora)
  return abre(arm, para, agora)
}

const doisDigitos = (n: number) => String(n).padStart(2, '0')

export function quandoFoi(em: number, agora: number): string | null {
  if (agora - em < SEM_AVISO_MS) return null
  const d = new Date(em)
  const h = new Date(agora)
  const hora = `${doisDigitos(d.getHours())}:${doisDigitos(d.getMinutes())}`
  const dias = Math.round(
    (new Date(h.getFullYear(), h.getMonth(), h.getDate()).getTime() -
      new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) /
      864e5,
  )
  const dia =
    dias <= 0
      ? translate('client.draft.today')
      : dias === 1
        ? translate('client.draft.yesterday')
        : dias < 7
          ? d.toLocaleDateString(screenLocale(), { weekday: 'long' })
          : d.toLocaleDateString(screenLocale(), { day: 'numeric', month: 'short' }).replace('.', '')
  return translate('client.draft.from', { day: dia, time: hora })
}
