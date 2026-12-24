import type { AppFunction, FunctionRoute } from '../appFunction'
import { Work } from './Work'

const screen: FunctionRoute['tela'] = (p) => (
  <Work aba={['rotinas', 'operacao', 'organizacao'].includes(p.aba ?? '') ? (p.aba as string) : 'tarefas'} />
)

export const appFunction: AppFunction = {
  ids: ['trabalho-tarefas', 'trabalho-rotinas', 'trabalho-operacao', 'trabalho-organizacao'],
  paginas: [{ nome: 'trabalho', prefixos: ['/trabalho'] }],
  rotas: [
    { padrao: '/trabalho', tela: screen },
    { padrao: '/trabalho/:aba', tela: screen },
  ],
}
