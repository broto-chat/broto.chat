import type { AppFunction } from '../appFunction'
import { Team } from './Team'

export const appFunction: AppFunction = {
  ids: ['team-gallery', 'team-list', 'team-people', 'team-org-chart', 'team-map', 'team-templates'],
  paginas: [{ nome: 'equipe', prefixos: ['/team'], exatas: ['/agents', '/work/agents'] }],
  rotas: [
    { padrao: '/agents', tela: (_, shell) => <Team vista="agents" novoAgente={shell.novoAgente} /> },
    {
      padrao: '/work/agents',
      tela: (_, shell) => <Team vista="agents" novoAgente={shell.novoAgente} />,
    },
    {
      padrao: '/team',
      tela: (p, shell) => <Team vista={p.vista ?? 'agents'} novoAgente={shell.novoAgente} />,
    },
    {
      padrao: '/team/org-chart/:pessoa',
      tela: (p, shell) => <Team vista="org-chart" pessoa={p.pessoa} novoAgente={shell.novoAgente} />,
    },
    {
      padrao: '/team/:vista',
      tela: (p, shell) => <Team vista={p.vista ?? 'agents'} novoAgente={shell.novoAgente} />,
    },
  ],
}
