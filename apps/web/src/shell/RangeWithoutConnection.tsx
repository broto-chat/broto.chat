import { reconnect, useAppState } from '../client/store'
import { useT } from '../common/i18n'
import { Icon } from '../primitives/Icon'

export function RangeBodyWithoutConnection({ tenta }: { tenta: () => void }) {
  const { t } = useT()
  return (
    <div className="faixa-sem-conexao" role="status">
      <Icon nome="aviso" tamanho={16} />
      <span>{t('shell.offline.body')}</span>
      <button type="button" onClick={tenta}>
        {t('shell.app.retry')}
      </button>
    </div>
  )
}

export function RangeWithoutConnection() {
  const fell = useAppState((e) => e.conexao === 'caiu')
  return fell ? <RangeBodyWithoutConnection tenta={reconnect} /> : null
}
