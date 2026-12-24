import { describe, expect, test } from 'bun:test'
import { type Arrasto, agenteQueMuda, ehAgente, gravaArrasto, pegaArrasto, temArrasto } from './arrasto'

function arrasta(a: Arrasto) {
  const dados = new Map<string, string>()
  gravaArrasto({ setData: (tipo, valor) => void dados.set(tipo, valor) }, a)
  expect(temArrasto({ types: [...dados.keys()] })).toBe(true)
  return pegaArrasto({ getData: (tipo) => dados.get(tipo) ?? '' }) as Arrasto
}

const quirino = { id: 'a1', responsavelId: 'p1', setorId: 's1' }
const agentes = [quirino, { id: 'a2', responsavelId: null, setorId: null }]

describe('dragging in the org chart', () => {
  test('an agent dropped on a person changes who looks after it', () => {
    const a = arrasta({ tipo: 'agent', id: 'a1' })
    expect(ehAgente(a)).toBe(true)
    expect(agenteQueMuda(a, { responsavelId: 'p2' }, agentes)).toBe(quirino)
    expect(agenteQueMuda(a, { responsavelId: null }, agentes)).toBe(quirino)
  })

  test('an agent dropped on a department changes department', () => {
    const a = arrasta({ tipo: 'agent', id: 'a1' })
    expect(agenteQueMuda(a, { setorId: 's2' }, agentes)).toBe(quirino)
    expect(agenteQueMuda(a, { setorId: null }, agentes)).toBe(quirino)
  })

  test('dropping where it already is changes nothing', () => {
    const a = arrasta({ tipo: 'agent', id: 'a1' })
    expect(agenteQueMuda(a, { responsavelId: 'p1' }, agentes)).toBeNull()
    expect(agenteQueMuda(a, { setorId: 's1' }, agentes)).toBeNull()
  })

  test('a department is not accepted by a person or by another department', () => {
    const s = arrasta({ tipo: 'setor', id: 'a1' })
    expect(ehAgente(s)).toBe(false)
    expect(agenteQueMuda(s, { responsavelId: 'p2' }, agentes)).toBeNull()
    expect(agenteQueMuda(s, { setorId: 's2' }, agentes)).toBeNull()
  })

  test('something dragged from outside is ignored', () => {
    expect(temArrasto({ types: ['text/plain'] })).toBe(false)
    expect(pegaArrasto({ getData: () => '' })).toBeNull()
  })
})
