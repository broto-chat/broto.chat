import type { AppFunction } from '../appFunction'
import { Team } from './Team'

export const appFunction: AppFunction = {
  ids: ['team-gallery', 'team-list', 'team-people', 'team-org-chart', 'team-map', 'team-templates'],
  paginas: [{ nome: 'equipe', prefixos: ['/team'], exatas: ['/agents', '/work/agents'] }],
  rotas: [
    { padrao: '/agents', tela: (_, shell) => <Team view="agents" onNewAgent={shell.novoAgente} /> },
    {
      padrao: '/work/agents',
      tela: (_, shell) => <Team view="agents" onNewAgent={shell.novoAgente} />,
    },
    {
      padrao: '/team',
      tela: (p, shell) => <Team view={p.vista ?? 'agents'} onNewAgent={shell.novoAgente} />,
    },
    {
      padrao: '/team/org-chart/:pessoa',
      tela: (p, shell) => <Team view="org-chart" person={p.pessoa} onNewAgent={shell.novoAgente} />,
    },
    {
      padrao: '/team/:vista',
      tela: (p, shell) => <Team view={p.vista ?? 'agents'} onNewAgent={shell.novoAgente} />,
    },
  ],
}
