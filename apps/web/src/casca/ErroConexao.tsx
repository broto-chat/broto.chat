import type { ReactNode } from 'react'
import { useT } from '../comum/i18n'
import { Broto } from '../primitivas/Broto'
import { Botao } from '../primitivas/base'
import { CartaoEntrada } from '../primitivas/CartaoEntrada'
import { PainelServidor } from './PainelServidor'

export function ErroConexaoVista({ aoTentar, painel }: { aoTentar: () => void; painel?: ReactNode }) {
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
        <Botao tipo="secundario" onClick={aoTentar}>
          {t('shell.app.retry')}
        </Botao>
        {painel}
      </div>
    </CartaoEntrada>
  )
}

export function ErroConexao({ aoTentar }: { aoTentar: () => void }) {
  return <ErroConexaoVista aoTentar={aoTentar} painel={<PainelServidor />} />
}
