import type { Funcao, RotaDaFuncao } from '../funcao'
import { Ajustes } from './Ajustes'
import { Novidades } from './servidor/Novidades'
import { PilulaAtualizacao } from './servidor/PilulaAtualizacao'

const tela: RotaDaFuncao['tela'] = (p) => (
  <Ajustes secao={p.secao ?? 'inicio'} raiz={!p.secao} sub={p.sub} id={p.id} />
)

export const funcao: Funcao = {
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
    { padrao: '/uso', tela: () => <Ajustes secao="uso" /> },
    { padrao: '/ajustes', tela },
    { padrao: '/ajustes/:secao', tela },
    { padrao: '/ajustes/:secao/:sub', tela },
    { padrao: '/ajustes/:secao/:sub/:id', tela },
  ],
  rodapeDaLista: [PilulaAtualizacao],
  fundo: [Novidades],
}
