import { describe, expect, test } from 'bun:test'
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
    ids: ['equipe-lista'],
    paginas: [{ nome: 'equipe', prefixos: ['/equipe'], exatas: ['/trabalho/agentes'] }],
    rotas: [
      { padrao: '/trabalho/agentes', tela: screen },
      { padrao: '/equipe/:vista', tela: screen },
    ],
  },
  { ids: ['inicio'], paginas: [], rotas: [{ padrao: '/', tela: screen }] },
  {
    ids: ['trabalho-tarefas'],
    paginas: [{ nome: 'trabalho', prefixos: ['/trabalho'] }],
    rotas: [{ padrao: '/trabalho/:aba', tela: screen }],
  },
]

describe('shell routes', () => {
  const routes = orderRoutes(functions)

  test('the route without a parameter beats the one with a parameter of the same length', () => {
    expect(findRoute(routes, '/trabalho/agentes', matches)?.rota.padrao).toBe('/trabalho/agentes')
    expect(findRoute(routes, '/trabalho/rotinas', matches)?.p).toEqual({ aba: 'rotinas' })
  })

  test('whatever no route catches opens home', () => {
    expect(findRoute(routes, '/nada/aqui/mesmo', matches)?.rota.padrao).toBe('/')
  })

  test('the page comes from the exact route, else the longest prefix, else home', () => {
    expect(pageOf(functions, '/trabalho/agentes')).toBe('equipe')
    expect(pageOf(functions, '/trabalho/rotinas')).toBe('trabalho')
    expect(pageOf(functions, '/equipe/mapa')).toBe('equipe')
    expect(pageOf(functions, '/caixa')).toBe('inicio')
  })
})
