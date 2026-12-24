import type { WorkspaceLanguage } from '@broto/tipos'
import { FIELD_NAME, timezoneHour, timezoneWhen } from '@broto/tipos'
import { tradutorNucleo } from '../catalogos/nucleo'
import type { Chamada } from '../historico'

export function rotuloMotor(execucaoId: string, etapa?: string): string {
  return etapa ? `[motor exec=${execucaoId}] ${etapa}` : `[motor exec=${execucaoId}]`
}

export const agora = () => Date.now()

export function quandoNoIdioma(ms: number, fuso: string, idioma?: WorkspaceLanguage) {
  const { t } = tradutorNucleo(idioma)
  const base = timezoneWhen(ms, fuso)
  const hora = timezoneHour(ms, fuso)
  if (!base.includes(' às ')) return t('quando.hoje', { hora })
  if (base.startsWith('amanhã')) return t('quando.amanha', { hora })
  return t('quando.data', { data: base.split(' às ')[0] ?? '', hora })
}

export const SILENCIO = '[[silence]]'
export const SILENCIO_ANTIGO = '[[silencio]]'
export const temSilencio = (t: string) => t.includes(SILENCIO) || t.includes(SILENCIO_ANTIGO)
export const semSilencio = (t: string) => t.replaceAll(SILENCIO, '').replaceAll(SILENCIO_ANTIGO, '')

function valorDoResumo(v: unknown, idioma: WorkspaceLanguage | undefined, nivel = 0): string {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'boolean') return tradutorNucleo(idioma).t(v ? 'resumo.sim' : 'resumo.nao')
  if (typeof v === 'string') return v.length > 120 ? `${v.slice(0, 120)}…` : v
  if (typeof v === 'number') return String(v)
  if (Array.isArray(v)) return v.length ? v.map((x) => valorDoResumo(x, idioma, nivel + 1)).join(', ') : '—'
  if (typeof v === 'object') {
    const campos = Object.entries(v as Record<string, unknown>).filter(([, x]) => x !== undefined)
    if (!campos.length) return '—'
    const texto = campos
      .map(([k, x]) => `${FIELD_NAME[k] ?? k}: ${valorDoResumo(x, idioma, nivel + 1)}`)
      .join('; ')
    return nivel > 0 ? `(${texto})` : texto
  }
  return String(v)
}

export function resumoDe(c: Chamada, idioma?: WorkspaceLanguage) {
  const a = c.argumentos
  const { t } = tradutorNucleo(idioma)
  if (c.nome === 'rodar_comando') return t('resumo.comando', { comando: String(a.comando ?? '') })
  if (c.nome === 'chamar_api')
    return `${String(a.metodo ?? 'POST')} ${String(a.url ?? '')}${a.corpo ? ` · ${t('resumo.corpo')}: ${valorDoResumo(a.corpo, idioma)}` : ''}`
  return Object.entries(a)
    .map(([k, v]) =>
      k === 'dados' && v && typeof v === 'object' && !Array.isArray(v)
        ? valorDoResumo(v, idioma)
        : `${FIELD_NAME[k] ?? k}: ${valorDoResumo(v, idioma)}`,
    )
    .join(' · ')
}

export function textoDoPedido(quantos: number, titulo: string, idioma?: WorkspaceLanguage) {
  const { t } = tradutorNucleo(idioma)
  let fim = Math.min(titulo.length, 400)
  while (fim > 0 && /[\s.]/.test(titulo[fim - 1] as string)) fim--
  const oQue = titulo.slice(0, Math.min(fim, 160))
  if (!oQue) return quantos > 1 ? t('pedido.varios', { n: quantos }) : t('pedido.um')
  return quantos > 1 ? t('pedido.variosUltimo', { n: quantos, oQue }) : t('pedido.umComTitulo', { oQue })
}
