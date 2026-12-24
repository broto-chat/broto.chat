import type { Funcao, Parametros, RotaDaFuncao } from '../funcao'
import { Conversa } from './Conversa'

const tela: RotaDaFuncao['tela'] = (p: Parametros, casca) => (
  <Conversa
    key={p.id}
    id={p.id as string}
    thread={p.thread ?? null}
    painel={casca.painelAberto}
    alternaPainel={casca.alternaPainel}
  />
)

export const funcao: Funcao = {
  ids: ['conversa-direta', 'canal'],
  paginas: [{ nome: 'conversa', prefixos: ['/c/'] }],
  rotas: [
    { padrao: '/c/:id', tela },
    { padrao: '/c/:id/t/:thread', tela },
  ],
}
