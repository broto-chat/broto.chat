import { currentLanguage, t } from '../../comum/i18n'
import { baseHour, when } from '../../primitivas/base'

const DIA = 86_400_000
const inicio = (ts: number) => new Date(ts).setHours(0, 0, 0, 0)

function nomeDoDia(ts: number) {
  const dias = Math.round((inicio(ts) - inicio(Date.now())) / DIA)
  if (dias === 0) return t('work.task.today')
  if (dias === 1) return t('work.task.tomorrow')
  if (dias === -1) return t('work.routines.yesterday')
  const data = new Date(ts)
  if (Math.abs(dias) < 7) return data.toLocaleDateString(currentLanguage(), { weekday: 'long' }).split('-')[0]
  return data.toLocaleDateString(currentLanguage(), { day: 'numeric', month: 'short' }).replace('.', '')
}

export const proximaVez = (ts: number) =>
  t('work.routines.nextAt', { day: nomeDoDia(ts) ?? '', time: baseHour(ts) })

export function ultimaVez(ts: number) {
  const dias = Math.round((inicio(Date.now()) - inicio(ts)) / DIA)
  const recente = Date.now() - ts < 12 * 3_600_000
  if (recente || dias > 1) return t('work.routines.ranAgo', { when: when(ts) })
  return t('work.routines.ranAt', { day: nomeDoDia(ts) ?? '', time: baseHour(ts) })
}
