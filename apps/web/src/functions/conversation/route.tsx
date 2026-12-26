import type { AppFunction, FunctionRoute, RouteParams } from '../appFunction'
import { Conversation } from './Conversation'

const screen: FunctionRoute['tela'] = (p: RouteParams, shell) => (
  <Conversation
    key={p.id}
    id={p.id as string}
    thread={p.thread ?? null}
    painel={shell.painelAberto}
    alternaPainel={shell.alternaPainel}
  />
)

export const appFunction: AppFunction = {
  ids: ['direct-conversation', 'channel'],
  paginas: [{ nome: 'conversa', prefixos: ['/c/'] }],
  rotas: [
    { padrao: '/c/:id', tela: screen },
    { padrao: '/c/:id/t/:thread', tela: screen },
  ],
}
