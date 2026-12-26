import type { AppFunction, FunctionRoute } from '../appFunction'
import { NewAgent } from './NewAgent'

const screen: FunctionRoute['tela'] = (p) => <NewAgent key={p.modelo ?? ''} modeloInicial={p.modelo} />

export const appFunction: AppFunction = {
  ids: ['new-agent'],
  paginas: [{ nome: 'novo', prefixos: ['/new'] }],
  rotas: [
    { padrao: '/new', tela: screen },
    { padrao: '/new/:modelo', tela: screen },
  ],
}
