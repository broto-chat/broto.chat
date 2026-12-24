import type { AppFunction, FunctionRoute } from '../appFunction'
import { Settings } from './Settings'
import { News } from './server/News'
import { UpdatePill } from './server/UpdatePill'

const screen: FunctionRoute['tela'] = (p) => (
  <Settings secao={p.secao ?? 'inicio'} raiz={!p.secao} sub={p.sub} id={p.id} />
)

export const appFunction: AppFunction = {
  ids: [
    'ajustes-conta',
    'ajustes-aparencia',
    'ajustes-notificacoes',
    'ajustes-inicio',
    'ajustes-comportamento',
    'ajustes-autonomia',
    'ajustes-ia',
    'ajustes-ia-uso',
    'ajustes-ia-claude',
    'ajustes-ia-voz',
    'ajustes-ia-agentes',
    'ajustes-convites',
    'ajustes-apps',
    'ajustes-app-detalhe',
    'ajustes-maquinas',
    'ajustes-cofre',
    'ajustes-time',
    'ajustes-pessoas',
    'ajustes-cargos',
    'ajustes-sso',
    'ajustes-historico',
    'ajustes-auditoria',
    'ajustes-workspace',
    'ajustes-onde',
    'ajustes-computador',
    'ajustes-servidor',
    'uso',
  ],
  paginas: [{ nome: 'ajustes', prefixos: ['/ajustes'], exatas: ['/uso'] }],
  rotas: [
    { padrao: '/uso', tela: () => <Settings secao="uso" /> },
    { padrao: '/ajustes', tela: screen },
    { padrao: '/ajustes/:secao', tela: screen },
    { padrao: '/ajustes/:secao/:sub', tela: screen },
    { padrao: '/ajustes/:secao/:sub/:id', tela: screen },
  ],
  rodapeDaLista: [UpdatePill],
  fundo: [News],
}
