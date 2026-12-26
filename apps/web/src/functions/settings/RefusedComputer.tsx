import { useT } from '../../common/i18n'
import { Button, Label } from '../../primitives/base'
import { Line } from '../../primitives/Line'

export function RefusedComputer({
  workspace,
  busy,
  failure,
  allowed,
  onReconnect,
  onForget,
}: {
  workspace: string
  busy: boolean
  failure: string
  allowed: boolean
  onReconnect: () => void
  onForget: () => void
}) {
  const { t } = useT()
  const action = failure ? 'settings.computer.who.retry' : 'settings.computer.who.reconnect'
  return (
    <Line
      titulo={workspace}
      texto={
        <span role="status">
          {failure ? t('settings.computer.who.failed', { motivo: failure }) : t('settings.computer.who.lost')}
        </span>
      }
    >
      <span className="linha">
        <Label papel="atencao">{t('settings.computer.who.refused')}</Label>
        <Button pequeno tipo="principal" disabled={!allowed || busy} onClick={onReconnect}>
          {t(busy ? 'settings.computer.who.reconnecting' : action)}
        </Button>
        <Button pequeno tipo="fantasma" disabled={busy} onClick={onForget}>
          {t('settings.computer.who.forget')}
        </Button>
      </span>
    </Line>
  )
}
