import type { AppFunction } from '../appFunction'
import { InboxStart } from './Inbox'
import { InboxPanel } from './InboxPanel'

export const appFunction: AppFunction = {
  ids: ['inicio', 'caixa'],
  paginas: [{ nome: 'caixa', exatas: ['/caixa'] }],
  rotas: [
    { padrao: '/', tela: () => <InboxStart /> },
    { padrao: '/caixa', tela: () => <InboxPanel /> },
  ],
}
