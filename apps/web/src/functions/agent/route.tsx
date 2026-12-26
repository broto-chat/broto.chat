import type { AppFunction, FunctionRoute } from '../appFunction'
import { Agent } from './Agent'

const screen: FunctionRoute['tela'] = (p) => (
  <Agent key={p.id} id={p.id as string} aba={p.aba ?? 'overview'} />
)

export const appFunction: AppFunction = {
  ids: [
    'agent-overview',
    'agent-instructions',
    'agent-appearance',
    'agent-memory',
    'agent-access',
    'agent-brain',
    'agent-computer',
    'agent-routines',
  ],
  paginas: [{ nome: 'agentes', prefixos: ['/a/'] }],
  rotas: [
    { padrao: '/a/:id', tela: screen },
    { padrao: '/a/:id/:aba', tela: screen },
  ],
}
