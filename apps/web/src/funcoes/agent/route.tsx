import type { Funcao, RotaDaFuncao } from '../funcao'
import { Agent } from './Agent'

const screen: RotaDaFuncao['tela'] = (p) => <Agent key={p.id} id={p.id as string} aba={p.aba ?? 'visao'} />

export const funcao: Funcao = {
  ids: [
    'agente-visao',
    'agente-instrucoes',
    'agente-aparencia',
    'agente-memoria',
    'agente-acesso',
    'agente-cerebro',
    'agente-computador',
    'agente-rotinas',
  ],
  paginas: [{ nome: 'agentes', prefixos: ['/a/'] }],
  rotas: [
    { padrao: '/a/:id', tela: screen },
    { padrao: '/a/:id/:aba', tela: screen },
  ],
}
