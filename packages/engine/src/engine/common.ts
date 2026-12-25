import type { Run, WorkspaceLanguage } from '@broto/types'
import { decide, FIELD_NAME, inLanguage, redact, timezoneHour, timezoneWhen } from '@broto/types'
import { coreTranslator } from '../catalogs/core'
import type { Call } from '../history'
import type { Tool } from '../tools/common'

export interface EngineLog {
  info(msg: string, fields?: Record<string, unknown>): void
  warn(msg: string, fields?: Record<string, unknown>): void
  error(msg: string, fields?: Record<string, unknown>): void
}

const oneLine = (msg: string, fields: Record<string, unknown> = {}) =>
  redact(
    [
      `[motor] ${msg}`,
      ...Object.entries(fields).map(
        ([k, v]) => `${k}=${(typeof v === 'string' ? v : JSON.stringify(v)).replace(/\s+/g, ' ')}`,
      ),
    ].join(' '),
  )

export const consoleLog: EngineLog = {
  info: (m, c) => console.info(oneLine(m, c)),
  warn: (m, c) => console.warn(oneLine(m, c)),
  error: (m, c) => console.error(oneLine(m, c)),
}

export const runFields = (e: Pick<Run, 'id' | 'agenteId' | 'workspaceId'>, stage?: string) => ({
  execucao: e.id,
  agente: e.agenteId,
  workspace: e.workspaceId,
  ...(stage ? { etapa: stage } : {}),
})

export const now = () => Date.now()

export function languageWhen(ms: number, timezone: string, language?: WorkspaceLanguage) {
  const { t } = coreTranslator(language)
  const base = timezoneWhen(ms, timezone)
  const hour = timezoneHour(ms, timezone)
  if (!base.includes(' às ')) return t('quando.hoje', { hora: hour })
  if (base.startsWith('amanhã')) return t('quando.amanha', { hora: hour })
  return t('quando.data', { data: base.split(' às ')[0] ?? '', hora: hour })
}

export const SILENCE = '[[silence]]'
export const OLD_SILENCE = '[[silencio]]'
export const hasSilence = (t: string) => t.includes(SILENCE) || t.includes(OLD_SILENCE)
export const withoutSilence = (t: string) => t.replaceAll(SILENCE, '').replaceAll(OLD_SILENCE, '')

function summaryValue(v: unknown, language: WorkspaceLanguage | undefined, level = 0): string {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'boolean') return coreTranslator(language).t(v ? 'resumo.sim' : 'resumo.nao')
  if (typeof v === 'string') return v.length > 120 ? `${v.slice(0, 120)}…` : v
  if (typeof v === 'number') return String(v)
  if (Array.isArray(v)) return v.length ? v.map((x) => summaryValue(x, language, level + 1)).join(', ') : '—'
  if (typeof v === 'object') {
    const fields = Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined)
    if (!fields.length) return '—'
    const text = fields
      .map(([k, x]) => `${FIELD_NAME[k] ?? k}: ${summaryValue(x, language, level + 1)}`)
      .join('; ')
    return level > 0 ? `(${text})` : text
  }
  return String(v)
}

export const titleOf = (f: Tool, args: Record<string, unknown>, language?: WorkspaceLanguage) =>
  inLanguage(language ?? 'en', () => f.titulo(args, coreTranslator(language).t))

export function summaryOf(c: Call, language?: WorkspaceLanguage) {
  return inLanguage(language ?? 'en', () => summaryText(c, language))
}

export const decideIn = (language: WorkspaceLanguage, ...args: Parameters<typeof decide>) =>
  inLanguage(language, () => decide(...args))

function summaryText(c: Call, language?: WorkspaceLanguage) {
  const a = c.argumentos
  const { t } = coreTranslator(language)
  if (c.nome === 'rodar_comando') return t('resumo.comando', { comando: String(a.comando ?? '') })
  if (c.nome === 'chamar_api')
    return `${String(a.metodo ?? 'POST')} ${String(a.url ?? '')}${a.corpo ? ` · ${t('resumo.corpo')}: ${summaryValue(a.corpo, language)}` : ''}`
  return Object.entries(a)
    .map(([k, v]) =>
      k === 'dados' && v && typeof v === 'object' && !Array.isArray(v)
        ? summaryValue(v, language)
        : `${FIELD_NAME[k] ?? k}: ${summaryValue(v, language)}`,
    )
    .join(' · ')
}

export function requestText(count: number, title: string, language?: WorkspaceLanguage) {
  const { t } = coreTranslator(language)
  let end = Math.min(title.length, 400)
  while (end > 0 && /[\s.]/.test(title[end - 1] as string)) end--
  const oThat = title.slice(0, Math.min(end, 160))
  if (!oThat) return count > 1 ? t('pedido.varios', { n: count }) : t('pedido.um')
  return count > 1
    ? t('pedido.variosUltimo', { n: count, oQue: oThat })
    : t('pedido.umComTitulo', { oQue: oThat })
}
