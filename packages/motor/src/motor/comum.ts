import type { Execucao, Idioma } from '@broto/tipos'
import { horaNoFuso, NOME_CAMPO, quandoNoFuso, redige } from '@broto/tipos'
import { tradutorNucleo } from '../catalogos/nucleo'
import type { Chamada } from '../historico'

export interface LogMotor {
  info(msg: string, campos?: Record<string, unknown>): void
  warn(msg: string, campos?: Record<string, unknown>): void
  error(msg: string, campos?: Record<string, unknown>): void
}

const umaLinha = (msg: string, campos: Record<string, unknown> = {}) =>
  redige(
    [
      `[motor] ${msg}`,
      ...Object.entries(campos).map(
        ([k, v]) => `${k}=${(typeof v === 'string' ? v : JSON.stringify(v)).replace(/\s+/g, ' ')}`,
      ),
    ].join(' '),
  )

export const logNoConsole: LogMotor = {
  info: (m, c) => console.info(umaLinha(m, c)),
  warn: (m, c) => console.warn(umaLinha(m, c)),
  error: (m, c) => console.error(umaLinha(m, c)),
}

export const camposDaExecucao = (e: Pick<Execucao, 'id' | 'agenteId' | 'workspaceId'>, etapa?: string) => ({
  execucao: e.id,
  agente: e.agenteId,
  workspace: e.workspaceId,
  ...(etapa ? { etapa } : {}),
})

export const agora = () => Date.now()

export function quandoNoIdioma(ms: number, fuso: string, idioma?: Idioma) {
  const { t } = tradutorNucleo(idioma)
  const base = quandoNoFuso(ms, fuso)
  const hora = horaNoFuso(ms, fuso)
  if (!base.includes(' às ')) return t('quando.hoje', { hora })
  if (base.startsWith('amanhã')) return t('quando.amanha', { hora })
  return t('quando.data', { data: base.split(' às ')[0] ?? '', hora })
}

export const SILENCIO = '[[silencio]]'

function valorDoResumo(v: unknown, idioma: Idioma | undefined, nivel = 0): string {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'boolean') return tradutorNucleo(idioma).t(v ? 'resumo.sim' : 'resumo.nao')
  if (typeof v === 'string') return v.length > 120 ? `${v.slice(0, 120)}…` : v
  if (typeof v === 'number') return String(v)
  if (Array.isArray(v)) return v.length ? v.map((x) => valorDoResumo(x, idioma, nivel + 1)).join(', ') : '—'
  if (typeof v === 'object') {
    const campos = Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined)
    if (!campos.length) return '—'
    const texto = campos
      .map(([k, x]) => `${NOME_CAMPO[k] ?? k}: ${valorDoResumo(x, idioma, nivel + 1)}`)
      .join('; ')
    return nivel > 0 ? `(${texto})` : texto
  }
  return String(v)
}

export function resumoDe(c: Chamada, idioma?: Idioma) {
  const a = c.argumentos
  const { t } = tradutorNucleo(idioma)
  if (c.nome === 'rodar_comando') return t('resumo.comando', { comando: String(a.comando ?? '') })
  if (c.nome === 'chamar_api')
    return `${String(a.metodo ?? 'POST')} ${String(a.url ?? '')}${a.corpo ? ` · ${t('resumo.corpo')}: ${valorDoResumo(a.corpo, idioma)}` : ''}`
  return Object.entries(a)
    .map(([k, v]) =>
      k === 'dados' && v && typeof v === 'object' && !Array.isArray(v)
        ? valorDoResumo(v, idioma)
        : `${NOME_CAMPO[k] ?? k}: ${valorDoResumo(v, idioma)}`,
    )
    .join(' · ')
}

export function textoDoPedido(quantos: number, titulo: string, idioma?: Idioma) {
  const { t } = tradutorNucleo(idioma)
  let fim = Math.min(titulo.length, 400)
  while (fim > 0 && /[\s.]/.test(titulo[fim - 1] as string)) fim--
  const oQue = titulo.slice(0, Math.min(fim, 160))
  if (!oQue) return quantos > 1 ? t('pedido.varios', { n: quantos }) : t('pedido.um')
  return quantos > 1 ? t('pedido.variosUltimo', { n: quantos, oQue }) : t('pedido.umComTitulo', { oQue })
}
