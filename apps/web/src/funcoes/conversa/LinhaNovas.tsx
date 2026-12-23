import { useT } from '../../comum/i18n'

export function LinhaNovas() {
  const { t } = useT()
  return (
    <div id="linha-novas" className="linha-novas">
      <span>{t('chat.newMarker')}</span>
    </div>
  )
}
