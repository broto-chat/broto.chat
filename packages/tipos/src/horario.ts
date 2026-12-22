import { localeDaTela, traduz } from './i18n'

const FUSO_PADRAO = 'America/Sao_Paulo'

function formata(ms: number, fuso: string, o: Intl.DateTimeFormatOptions) {
  try {
    return new Intl.DateTimeFormat(localeDaTela(), { ...o, timeZone: fuso || FUSO_PADRAO }).format(
      new Date(ms),
    )
  } catch {
    return new Intl.DateTimeFormat(localeDaTela(), { ...o, timeZone: FUSO_PADRAO }).format(new Date(ms))
  }
}

export const horaNoFuso = (ms: number, fuso: string) =>
  formata(ms, fuso, { hour: '2-digit', minute: '2-digit' })

export const dataHoraNoFuso = (ms: number, fuso: string) =>
  formata(ms, fuso, { dateStyle: 'short', timeStyle: 'short' })

export const dataNoFuso = (ms: number, fuso: string) => formata(ms, fuso, { dateStyle: 'short' })

export const agoraPorExtenso = (ms: number, fuso: string) =>
  formata(ms, fuso, { dateStyle: 'full', timeStyle: 'short' })

export type QuandoNoFuso = { dia: 'hoje' | 'amanha' | 'outro'; hora: string; data: string }

export function partesDoQuando(ms: number, fuso: string, agora = Date.now()): QuandoNoFuso {
  const dia = (t: number) => formata(t, fuso, { year: 'numeric', month: '2-digit', day: '2-digit' })
  const hora = horaNoFuso(ms, fuso)
  const data = formata(ms, fuso, { day: '2-digit', month: '2-digit' })
  if (dia(ms) === dia(agora)) return { dia: 'hoje', hora, data }
  if (dia(ms) === dia(agora + 24 * 3_600_000)) return { dia: 'amanha', hora, data }
  return { dia: 'outro', hora, data }
}

export function quandoNoFuso(ms: number, fuso: string, agora = Date.now()) {
  const q = partesDoQuando(ms, fuso, agora)
  if (q.dia === 'hoje') return q.hora
  if (q.dia === 'amanha') return traduz('time.tomorrowAt', { time: q.hora })
  return traduz('time.dateAt', { date: q.data, time: q.hora })
}
