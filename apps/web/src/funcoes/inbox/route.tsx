import type { Funcao } from '../funcao'
import { InboxStart } from './Inbox'
import { InboxPanel } from './InboxPanel'

export const funcao: Funcao = {
  ids: ['inicio', 'caixa'],
  paginas: [{ nome: 'caixa', exatas: ['/caixa'] }],
  rotas: [
    { padrao: '/', tela: () => <InboxStart /> },
    { padrao: '/caixa', tela: () => <InboxPanel /> },
  ],
}
