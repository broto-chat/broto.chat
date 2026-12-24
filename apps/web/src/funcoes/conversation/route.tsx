import type { Funcao, Parametros, RotaDaFuncao } from '../funcao'
import { Conversation } from './Conversation'

const screen: RotaDaFuncao['tela'] = (p: Parametros, shell) => (
  <Conversation
    key={p.id}
    id={p.id as string}
    thread={p.thread ?? null}
    painel={shell.painelAberto}
    alternaPainel={shell.alternaPainel}
  />
)

export const funcao: Funcao = {
  ids: ['conversa-direta', 'canal'],
  paginas: [{ nome: 'conversa', prefixos: ['/c/'] }],
  rotas: [
    { padrao: '/c/:id', tela: screen },
    { padrao: '/c/:id/t/:thread', tela: screen },
  ],
}
