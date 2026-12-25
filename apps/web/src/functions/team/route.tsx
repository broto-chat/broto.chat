import type { AppFunction } from '../appFunction'
import { Team } from './Team'

export const appFunction: AppFunction = {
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
    { padrao: '/agentes', tela: (_, shell) => <Team vista="agentes" novoAgente={shell.novoAgente} /> },
    {
      padrao: '/trabalho/agentes',
      tela: (_, shell) => <Team vista="agentes" novoAgente={shell.novoAgente} />,
    },
    {
      padrao: '/equipe',
      tela: (p, shell) => <Team vista={p.vista ?? 'agentes'} novoAgente={shell.novoAgente} />,
    },
    {
      padrao: '/equipe/organograma/:pessoa',
      tela: (p, shell) => <Team vista="organograma" pessoa={p.pessoa} novoAgente={shell.novoAgente} />,
    },
    {
      padrao: '/equipe/:vista',
      tela: (p, shell) => <Team vista={p.vista ?? 'agentes'} novoAgente={shell.novoAgente} />,
    },
  ],
}
