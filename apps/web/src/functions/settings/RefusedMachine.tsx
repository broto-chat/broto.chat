import type { ComputerState } from '@broto/types'
import { useT } from '../../common/i18n'
import { Button, Interruptor, Label } from '../../primitives/base'
import { Line } from '../../primitives/Line'
import type { LinePhase } from './computerReconnect'

export function RefusedControls({
  phase,
  allowed,
  onReconnect,
  onForget,
}: {
  phase: LinePhase
  allowed: boolean
  onReconnect: () => void
  onForget: () => void
}) {
  const { t } = useT()
  const busy = phase === 'reconnecting'
  const action = () => {
    if (busy) return t('settings.computer.who.reconnecting')
    return phase === 'failed' ? t('settings.computer.who.retry') : t('settings.computer.who.reconnect')
  }
  return (
    <>
      <Label papel="atencao">{t('settings.computer.who.needsReconnect')}</Label>
      <Button pequeno tipo="principal" disabled={!allowed || busy} onClick={onReconnect}>
        {action()}
      </Button>
      <Button pequeno tipo="fantasma" disabled={busy} onClick={onForget}>
        {t('settings.computer.who.forget')}
      </Button>
    </>
  )
}

export function OtherWorkspace({
  machine,
  onToggle,
  onForget,
}: {
  machine: ComputerState['maquinas'][number]
  onToggle: (on: boolean) => void
  onForget: () => void
}) {
  const { t } = useT()
  const refused = machine.ligada && machine.recusada
  return (
    <Line
      titulo={machine.workspaceNome}
      texto={refused ? t('settings.computer.who.otherRefused') : t('settings.computer.who.other')}
    >
      <span className="linha">
        {refused ? (
          <Label papel="atencao">{t('settings.computer.who.needsReconnect')}</Label>
        ) : (
          <Interruptor
            rotulo={t('settings.computer.who.agentsOfOther', { nome: machine.workspaceNome })}
            ligado={machine.ligada}
            muda={onToggle}
          />
        )}
        <Button pequeno tipo="fantasma" onClick={onForget}>
          {t('settings.computer.who.forget')}
        </Button>
      </span>
    </Line>
  )
}
