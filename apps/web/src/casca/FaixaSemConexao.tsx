import { reconnect, useEstado } from '../cliente/store'
import { useT } from '../comum/i18n'
import { Icone } from '../primitivas/Icone'

export function CorpoFaixaSemConexao({ tenta }: { tenta: () => void }) {
  const { t } = useT()
  return (
    <div className="faixa-sem-conexao" role="status">
      <Icone nome="aviso" tamanho={16} />
      <span>{t('shell.offline.body')}</span>
      <button type="button" onClick={tenta}>
        {t('shell.app.retry')}
      </button>
    </div>
  )
}

export function FaixaSemConexao() {
  const caiu = useEstado((e) => e.conexao === 'caiu')
  return caiu ? <CorpoFaixaSemConexao tenta={reconnect} /> : null
}
