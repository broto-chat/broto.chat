import { useT } from '../../common/i18n'

export function NewLine() {
  const { t } = useT()
  return (
    <div id="linha-novas" className="linha-novas">
      <span>{t('chat.newMarker')}</span>
    </div>
  )
}
