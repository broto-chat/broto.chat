import type { Funcao, RotaDaFuncao } from '../funcao'
import { NewAgent } from './NewAgent'

const screen: RotaDaFuncao['tela'] = (p) => <NewAgent key={p.modelo ?? ''} modeloInicial={p.modelo} />

export const funcao: Funcao = {
  ids: ['novo-agente'],
  paginas: [{ nome: 'novo', prefixos: ['/novo'] }],
  rotas: [
    { padrao: '/novo', tela: screen },
    { padrao: '/novo/:modelo', tela: screen },
  ],
}
