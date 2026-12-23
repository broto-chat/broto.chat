import type { Funcao } from '../funcao'
import { Inicio } from './Caixa'
import { CaixaDeEntrada } from './CaixaDeEntrada'

export const funcao: Funcao = {
  ids: ['inicio', 'caixa'],
  paginas: [{ nome: 'caixa', exatas: ['/caixa'] }],
  rotas: [
    { padrao: '/', tela: () => <Inicio /> },
    { padrao: '/caixa', tela: () => <CaixaDeEntrada /> },
  ],
}
