import { describe, expect, test } from 'bun:test'
import { currentPagePath } from '@broto/types'
import { FUNCTIONS } from '../functions'
import type { AppFunction } from '../functions/appFunction'
import { findRoute, orderRoutes, pageOf } from './routes'

const screen = () => null
const matches = (defaultValue: string, path: string) => {
  const a = defaultValue.split('/')
  const b = path.split('/')
  if (a.length !== b.length) return null
  const p: Record<string, string> = {}
  for (const [i, x] of a.entries()) {
    const y = b[i] as string
    if (x.startsWith(':')) p[x.slice(1)] = y
    else if (x !== y) return null
  }
  return p
}
const functions: AppFunction[] = [
  {
    ids: ['team-list'],
    paginas: [{ nome: 'equipe', prefixos: ['/team'], exatas: ['/work/agents'] }],
    rotas: [
      { padrao: '/work/agents', tela: screen },
      { padrao: '/team/:vista', tela: screen },
    ],
  },
  { ids: ['inicio'], paginas: [], rotas: [{ padrao: '/', tela: screen }] },
  {
    ids: ['work-tasks'],
    paginas: [{ nome: 'trabalho', prefixos: ['/work'] }],
    rotas: [{ padrao: '/work/:aba', tela: screen }],
  },
]

describe('shell routes', () => {
  const routes = orderRoutes(functions)

  test('the route without a parameter beats the one with a parameter of the same length', () => {
    expect(findRoute(routes, '/work/agents', matches)?.rota.padrao).toBe('/work/agents')
    expect(findRoute(routes, '/work/routines', matches)?.p).toEqual({ aba: 'routines' })
  })

  test('whatever no route catches opens home', () => {
    expect(findRoute(routes, '/nada/aqui/mesmo', matches)?.rota.padrao).toBe('/')
  })

  test('the page comes from the exact route, else the longest prefix, else home', () => {
    expect(pageOf(functions, '/work/agents')).toBe('equipe')
    expect(pageOf(functions, '/work/routines')).toBe('trabalho')
    expect(pageOf(functions, '/team/map')).toBe('equipe')
    expect(pageOf(functions, '/inbox')).toBe('inicio')
  })

  test('every old page path lands on a real screen, not on home', () => {
    const real = orderRoutes(FUNCTIONS)
    const old = [
      '/caixa',
      '/uso',
      '/novo',
      '/novo/modelo-x',
      '/equipe',
      '/equipe/galeria',
      '/equipe/lista',
      '/equipe/pessoas',
      '/equipe/organograma',
      '/equipe/organograma/p1',
      '/equipe/mapa',
      '/equipe/pedidos',
      '/equipe/setores',
      '/equipe/governanca',
      '/agentes',
      '/trabalho',
      '/trabalho/tarefas',
      '/trabalho/rotinas',
      '/trabalho/operacao',
      '/trabalho/organizacao',
      '/trabalho/entregas',
      '/trabalho/agentes',
      '/reunioes',
      '/reunioes/r1',
      '/biblioteca',
      '/biblioteca/arquivos',
      '/biblioteca/habilidades',
      '/biblioteca/wiki',
      '/biblioteca/wiki/p1',
      '/a/ag1',
      ...['visao', 'instrucoes', 'aparencia', 'memoria', 'acesso', 'cerebro', 'computador', 'rotinas'].map(
        (t) => `/a/ag1/${t}`,
      ),
      '/ajustes',
      ...[
        'conta',
        'aparencia',
        'notificacoes',
        'inicio',
        'onde',
        'workspace',
        'comportamento',
        'comportamento/autonomia',
        'autonomia',
        'ia',
        'ia/uso',
        'ia/voz',
        'ia/agentes',
        'ia/claude',
        'claude',
        'apps',
        'apps/loja',
        'apps/acesso',
        'apps/integracoes',
        'apps/github',
        'apps/c/cx1',
        'github',
        'maquinas',
        'cofre',
        'time',
        'pessoas',
        'pessoas/convites',
        'cargos',
        'sso',
        'historico',
        'auditoria',
        'computador',
        'servidor',
        'uso',
        'geral',
        'agentes',
        'provedores',
        'contas',
      ].map((x) => `/ajustes/${x}`),
    ]
    const lost = old.filter((p) => {
      const found = findRoute(real, currentPagePath(`/w/ws1${p}`).slice('/w/ws1'.length) || '/', matches)
      return !found || found.rota.padrao === '/'
    })
    expect(lost).toEqual([])
  })
})
