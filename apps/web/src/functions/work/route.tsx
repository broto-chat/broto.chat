import type { AppFunction, FunctionRoute } from '../appFunction'
import { Work } from './Work'

const screen: FunctionRoute['tela'] = (p) => (
  <Work aba={['routines', 'operation', 'organization'].includes(p.aba ?? '') ? (p.aba as string) : 'tasks'} />
)

export const appFunction: AppFunction = {
  ids: ['work-tasks', 'work-routines', 'work-operation', 'work-organization'],
  paginas: [{ nome: 'trabalho', prefixos: ['/work'] }],
  rotas: [
    { padrao: '/work', tela: screen },
    { padrao: '/work/:aba', tela: screen },
  ],
}
