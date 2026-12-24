import type { ReactNode } from 'react'
import { useT } from '../common/i18n'
import { Broto } from '../primitives/Broto'
import { Button } from '../primitives/base'
import { InputCard } from '../primitives/InputCard'
import { ServerPanel } from './ServerPanel'

type Props = { aoTentar: () => void; tentando?: boolean }

export function ConnectionErrorView({ aoTentar, tentando, painel }: Props & { painel?: ReactNode }) {
  const { t } = useT()
  return (
    <InputCard
      passo="conexao"
      semJardim
      cabecalho={
        <div className="trio" aria-hidden="true">
          <Broto cor="ouro" tamanho={44} estado="idle" expressao="triste" />
        </div>
      }
    >
      <div className="entrada-form">
        <h1>{t('shell.app.serverDown')}</h1>
        <p className="entrada-suave" role="alert">
          {t('shell.app.serverDownHint')}
        </p>
        <Button tipo="secundario" onClick={aoTentar} disabled={tentando}>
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
