import { describe, expect, test } from 'bun:test'
import type { Funcao } from '../funcoes/funcao'
import { achaRota, paginaDe, rotasEmOrdem } from './rotas'

const tela = () => null
const casa = (padrao: string, caminho: string) => {
  const a = padrao.split('/')
  const b = caminho.split('/')
  if (a.length !== b.length) return null
  const p: Record<string, string> = {}
  for (const [i, x] of a.entries()) {
    const y = b[i] as string
    if (x.startsWith(':')) p[x.slice(1)] = y
    else if (x !== y) return null
  }
  return p
}
const funcoes: Funcao[] = [
  {
    ids: ['equipe-lista'],
    paginas: [{ nome: 'equipe', prefixos: ['/equipe'], exatas: ['/trabalho/agentes'] }],
    rotas: [
      { padrao: '/trabalho/agentes', tela },
      { padrao: '/equipe/:vista', tela },
    ],
  },
  { ids: ['inicio'], paginas: [], rotas: [{ padrao: '/', tela }] },
  {
    ids: ['trabalho-tarefas'],
    paginas: [{ nome: 'trabalho', prefixos: ['/trabalho'] }],
    rotas: [{ padrao: '/trabalho/:aba', tela }],
  },
]

describe('shell routes', () => {
  const rotas = rotasEmOrdem(funcoes)

  test('the route without a parameter beats the one with a parameter of the same length', () => {
    expect(achaRota(rotas, '/trabalho/agentes', casa)?.rota.padrao).toBe('/trabalho/agentes')
    expect(achaRota(rotas, '/trabalho/rotinas', casa)?.p).toEqual({ aba: 'rotinas' })
  })

  test('whatever no route catches opens home', () => {
    expect(achaRota(rotas, '/nada/aqui/mesmo', casa)?.rota.padrao).toBe('/')
  })

  test('the page comes from the exact route, else the longest prefix, else home', () => {
    expect(paginaDe(funcoes, '/trabalho/agentes')).toBe('equipe')
    expect(paginaDe(funcoes, '/trabalho/rotinas')).toBe('trabalho')
    expect(paginaDe(funcoes, '/equipe/mapa')).toBe('equipe')
    expect(paginaDe(funcoes, '/caixa')).toBe('inicio')
  })
})
