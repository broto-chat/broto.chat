import type { AppFunction } from '../appFunction'
import { InboxStart } from './Inbox'
import { InboxPanel } from './InboxPanel'

export const appFunction: AppFunction = {
  ids: ['home', 'inbox'],
  paginas: [{ nome: 'caixa', exatas: ['/inbox'] }],
  rotas: [
    { padrao: '/', tela: () => <InboxStart /> },
    { padrao: '/inbox', tela: () => <InboxPanel /> },
  ],
}
