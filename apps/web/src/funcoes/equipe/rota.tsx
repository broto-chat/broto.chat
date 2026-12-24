import type { Funcao } from '../funcao'
import { Equipe } from './Equipe'

export const funcao: Funcao = {
  ids: [
    'equipe-galeria',
    'equipe-lista',
    'equipe-pessoas',
    'equipe-organograma',
    'equipe-mapa',
    'equipe-modelos',
  ],
  paginas: [{ nome: 'equipe', prefixos: ['/equipe'], exatas: ['/agentes', '/trabalho/agentes'] }],
  rotas: [
    { padrao: '/agentes', tela: (_, casca) => <Equipe vista="agentes" novoAgente={casca.novoAgente} /> },
    {
      padrao: '/trabalho/agentes',
      tela: (_, casca) => <Equipe vista="agentes" novoAgente={casca.novoAgente} />,
    },
    {
      padrao: '/equipe',
      tela: (p, casca) => <Equipe vista={p.vista ?? 'agentes'} novoAgente={casca.novoAgente} />,
    },
    {
      padrao: '/equipe/:vista',
      tela: (p, casca) => <Equipe vista={p.vista ?? 'agentes'} novoAgente={casca.novoAgente} />,
    },
  ],
}
