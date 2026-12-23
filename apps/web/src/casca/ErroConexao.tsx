import type { ReactNode } from 'react'
import { useT } from '../comum/i18n'
import { Broto } from '../primitivas/Broto'
import { Botao } from '../primitivas/base'
import { CartaoEntrada } from '../primitivas/CartaoEntrada'
import { PainelServidor } from './PainelServidor'

type Props = { aoTentar: () => void; tentando?: boolean }

export function ErroConexaoVista({ aoTentar, tentando, painel }: Props & { painel?: ReactNode }) {
  const { t } = useT()
  return (
    <CartaoEntrada
      passo="conexao"
      semJardim
      cabecalho={
        <div className="trio" aria-hidden="true">
          <Broto cor="ouro" tamanho={44} estado="parado" expressao="triste" />
        </div>
      }
    >
      <div className="entrada-form">
        <h1>{t('shell.app.serverDown')}</h1>
        <p className="entrada-suave" role="alert">
          {t('shell.app.serverDownHint')}
        </p>
        <Botao tipo="secundario" onClick={aoTentar} disabled={tentando}>
          {t(tentando ? 'shell.app.retrying' : 'shell.app.retry')}
        </Botao>
        {painel}
      </div>
    </CartaoEntrada>
  )
}

export function ErroConexao(props: Props) {
  return <ErroConexaoVista {...props} painel={<PainelServidor />} />
}
