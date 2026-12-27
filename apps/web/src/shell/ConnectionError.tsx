import type { ReactNode } from 'react'
import { useT } from '../common/i18n'
import { Broto } from '../primitives/Broto'
import { Button } from '../primitives/base'
import { InputCard } from '../primitives/InputCard'
import { ServerPanel } from './ServerPanel'

type Props = { onTry: () => void; tentando?: boolean }

export function ConnectionErrorView({ onTry, tentando, painel }: Props & { painel?: ReactNode }) {
  const { t } = useT()
  return (
    <InputCard
      step="conexao"
      withoutGarden
      header={
        <div className="trio" aria-hidden="true">
          <Broto color="ouro" size={44} state="idle" expression="triste" />
        </div>
      }
    >
      <div className="entrada-form">
        <h1>{t('shell.app.serverDown')}</h1>
        <p className="entrada-suave" role="alert">
          {t('shell.app.serverDownHint')}
        </p>
        <Button tipo="secundario" onClick={onTry} disabled={tentando}>
          {t(tentando ? 'shell.app.retrying' : 'shell.app.retry')}
        </Button>
        {painel}
      </div>
    </InputCard>
  )
}

export function ConnectionError(props: Props) {
  return <ConnectionErrorView {...props} painel={<ServerPanel />} />
}
