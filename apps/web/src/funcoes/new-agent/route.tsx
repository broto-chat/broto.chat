import type { AppFunction, FunctionRoute } from '../appFunction'
import { NewAgent } from './NewAgent'

const screen: FunctionRoute['tela'] = (p) => <NewAgent key={p.modelo ?? ''} modeloInicial={p.modelo} />

export const appFunction: AppFunction = {
  ids: ['novo-agente'],
  paginas: [{ nome: 'novo', prefixos: ['/novo'] }],
  rotas: [
    { padrao: '/novo', tela: screen },
    { padrao: '/novo/:modelo', tela: screen },
  ],
}
