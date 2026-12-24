import { reconnect, useEstado } from '../cliente/store'
import { useT } from '../comum/i18n'
import { Icon } from '../primitivas/Icon'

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
  const fell = useEstado((e) => e.conexao === 'caiu')
  return fell ? <RangeBodyWithoutConnection tenta={reconnect} /> : null
}
