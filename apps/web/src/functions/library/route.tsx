import type { AppFunction, FunctionRoute } from '../appFunction'
import { Library } from './Library'

const screen: FunctionRoute['tela'] = (p) => <Library tab={p.aba ?? 'files'} id={p.id} />

export const appFunction: AppFunction = {
  ids: ['library-files', 'library-skills', 'library-wiki'],
  paginas: [{ nome: 'biblioteca', prefixos: ['/library'], exatas: ['/work/deliverables'] }],
  rotas: [
    { padrao: '/work/deliverables', tela: () => <Library tab="files" /> },
    { padrao: '/library', tela: screen },
    { padrao: '/library/:aba', tela: screen },
    { padrao: '/library/:aba/:id', tela: screen },
  ],
}
