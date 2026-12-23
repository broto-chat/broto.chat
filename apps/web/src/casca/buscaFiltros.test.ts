import { expect, test } from 'bun:test'
import { filtrosDaBusca, pedacosDoTrecho, porNome } from './buscaFiltros'

test('splits de: and em: from the text', () => {
  expect(filtrosDaBusca('migração de:Seiva em:#geral fatura')).toEqual({
    texto: 'migração fatura',
    de: 'seiva',
    em: 'geral',
  })
  expect(filtrosDaBusca('de:rui')).toEqual({ texto: '', de: 'rui' })
  expect(filtrosDaBusca('ideia de negócio')).toEqual({ texto: 'ideia de negócio' })
})

test('matches by the start of the name, accent-insensitive, and the exact one wins', () => {
  const l = [{ nome: 'Joãozinho' }, { nome: 'João' }]
  expect(porNome(l, 'joao')?.nome).toBe('João')
  expect(porNome(l, 'joaoz')?.nome).toBe('Joãozinho')
  expect(porNome(l, 'x')).toBeUndefined()
})

test('the snippet becomes pieces with the matches marked', () => {
  expect(pedacosDoTrecho('a \u0002migracao\u0003 do \u0002fatur\u0003amento')).toEqual([
    { texto: 'a ', achado: false },
    { texto: 'migracao', achado: true },
    { texto: ' do ', achado: false },
    { texto: 'fatur', achado: true },
    { texto: 'amento', achado: false },
  ])
})
