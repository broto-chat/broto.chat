import type { AppFunction, FunctionRoute } from '../appFunction'
import { Library } from './Library'

const screen: FunctionRoute['tela'] = (p) => <Library aba={p.aba ?? 'arquivos'} id={p.id} />

export const appFunction: AppFunction = {
  ids: ['biblioteca-arquivos', 'biblioteca-habilidades', 'biblioteca-wiki'],
  paginas: [{ nome: 'biblioteca', prefixos: ['/biblioteca'], exatas: ['/trabalho/entregas'] }],
  rotas: [
    { padrao: '/trabalho/entregas', tela: () => <Library aba="arquivos" /> },
    { padrao: '/biblioteca', tela: screen },
    { padrao: '/biblioteca/:aba', tela: screen },
    { padrao: '/biblioteca/:aba/:id', tela: screen },
  ],
}
