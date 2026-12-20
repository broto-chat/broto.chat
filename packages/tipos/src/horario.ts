const FUSO_PADRAO = 'America/Sao_Paulo'

function formata(ms: number, fuso: string, o: Intl.DateTimeFormatOptions) {
  try {
    return new Intl.DateTimeFormat('pt-BR', { ...o, timeZone: fuso || FUSO_PADRAO }).format(new Date(ms))
  } catch {
    return new Intl.DateTimeFormat('pt-BR', { ...o, timeZone: FUSO_PADRAO }).format(new Date(ms))
  }
}

export const horaNoFuso = (ms: number, fuso: string) =>
  formata(ms, fuso, { hour: '2-digit', minute: '2-digit' })

export const dataHoraNoFuso = (ms: number, fuso: string) =>
  formata(ms, fuso, { dateStyle: 'short', timeStyle: 'short' })

export const dataNoFuso = (ms: number, fuso: string) => formata(ms, fuso, { dateStyle: 'short' })

export const agoraPorExtenso = (ms: number, fuso: string) =>
  formata(ms, fuso, { dateStyle: 'full', timeStyle: 'short' })

export function quandoNoFuso(ms: number, fuso: string, agora = Date.now()) {
  const dia = (t: number) => formata(t, fuso, { year: 'numeric', month: '2-digit', day: '2-digit' })
  const hora = horaNoFuso(ms, fuso)
  if (dia(ms) === dia(agora)) return hora
  if (dia(ms) === dia(agora + 24 * 3_600_000)) return `amanhã às ${hora}`
  return `${formata(ms, fuso, { day: '2-digit', month: '2-digit' })} às ${hora}`
}
