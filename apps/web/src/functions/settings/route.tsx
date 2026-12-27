import type { AppFunction, FunctionRoute } from '../appFunction'
import { Settings } from './Settings'
import { News } from './server/News'
import { UpdatePill } from './server/UpdatePill'

const screen: FunctionRoute['tela'] = (p) => (
  <Settings section={p.secao ?? 'overview'} root={!p.secao} sub={p.sub} id={p.id} />
)

export const appFunction: AppFunction = {
  ids: [
    'settings-account',
    'settings-appearance',
    'settings-notifications',
    'settings-overview',
    'settings-behavior',
    'settings-autonomy',
    'settings-ai',
    'settings-ai-usage',
    'settings-ai-claude',
    'settings-ai-voice',
    'settings-ai-agents',
    'settings-invites',
    'settings-apps',
    'settings-app-detail',
    'settings-machines',
    'settings-vault',
    'settings-team',
    'settings-people',
    'settings-roles',
    'settings-sso',
    'settings-history',
    'settings-audit',
    'settings-workspace',
    'settings-where',
    'settings-computer',
    'settings-server',
    'usage',
  ],
  paginas: [{ nome: 'ajustes', prefixos: ['/settings'], exatas: ['/usage'] }],
  rotas: [
    { padrao: '/usage', tela: () => <Settings section="usage" /> },
    { padrao: '/settings', tela: screen },
    { padrao: '/settings/:secao', tela: screen },
    { padrao: '/settings/:secao/:sub', tela: screen },
    { padrao: '/settings/:secao/:sub/:id', tela: screen },
  ],
  rodapeDaLista: [UpdatePill],
  fundo: [News],
}
