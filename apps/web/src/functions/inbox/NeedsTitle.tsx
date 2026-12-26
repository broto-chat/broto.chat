import { useT } from '../../common/i18n'

export function NeedsTitle({
  total,
  inInbox,
  openInbox,
}: {
  total: number
  inInbox: number
  openInbox: () => void
}) {
  const { t } = useT()
  return (
    <div className="ini-titulo pede">
      <h2>{t('inbox.home.needs', { n: total })}</h2>
      {inInbox > 0 && (
        <button type="button" className="ini-link" onClick={openInbox}>
          {t('inbox.home.openInbox')}
        </button>
      )}
    </div>
  )
}
