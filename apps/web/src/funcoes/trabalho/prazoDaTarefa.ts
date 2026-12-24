import { currentLanguage, t } from '../../comum/i18n'

export function textoPrazo(prazo: number) {
  const hoje = new Date().setHours(0, 0, 0, 0)
  const dias = Math.round((new Date(prazo).setHours(0, 0, 0, 0) - hoje) / 86_400_000)
  if (dias < 0)
    return {
      texto: dias === -1 ? t('work.task.late.one', { n: -dias }) : t('work.task.late.other', { n: -dias }),
      papel: 'erro',
    }
  if (dias === 0) return { texto: t('work.task.today'), papel: 'atencao' }
  if (dias === 1) return { texto: t('work.task.tomorrow'), papel: 'atencao' }
  return {
    texto: new Date(prazo)
      .toLocaleDateString(currentLanguage(), { weekday: 'short', day: 'numeric', month: 'short' })
      .replace(/\./g, ''),
    papel: 'neutro',
  }
}
export const diaDoInput = (t: number | null) => {
  if (!t) return ''
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
