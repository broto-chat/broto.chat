import { useT } from '../../common/i18n'
import { Button, Empty } from '../../primitives/base'

export function NoMeetings({
  missingEngine,
  canChange,
  inApp,
  onOpenVoice,
}: {
  missingEngine: string | null
  canChange: boolean
  inApp: boolean
  onOpenVoice: () => void
}) {
  const { t } = useT()
  if (!missingEngine)
    return (
      <Empty
        title={t('meetings.empty.title')}
        text={inApp ? t('meetings.empty.app') : t('meetings.empty.browser')}
      />
    )
  return (
    <Empty
      title={t('meetings.empty.noEngine')}
      text={canChange ? missingEngine : t('meetings.empty.askAdmin')}
    >
      {canChange && (
        <Button tipo="principal" onClick={onOpenVoice}>
          {t('meetings.empty.openVoice')}
        </Button>
      )}
    </Empty>
  )
}
