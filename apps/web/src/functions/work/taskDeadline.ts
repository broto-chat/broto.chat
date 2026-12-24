import { currentLanguage, t } from '../../common/i18n'

export function deadlineText(deadline: number) {
  const today = new Date().setHours(0, 0, 0, 0)
  const days = Math.round((new Date(deadline).setHours(0, 0, 0, 0) - today) / 86_400_000)
  if (days < 0)
    return {
      texto: days === -1 ? t('work.task.late.one', { n: -days }) : t('work.task.late.other', { n: -days }),
      papel: 'erro',
    }
  if (days === 0) return { texto: t('work.task.today'), papel: 'atencao' }
  if (days === 1) return { texto: t('work.task.tomorrow'), papel: 'atencao' }
  return {
    texto: new Date(deadline)
      .toLocaleDateString(currentLanguage(), { weekday: 'short', day: 'numeric', month: 'short' })
      .replace(/\./g, ''),
    papel: 'neutro',
  }
}
export const inputDay = (t: number | null) => {
  if (!t) return ''
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
