import { describe, expect, test } from 'bun:test'
import { agentToChange, type Drag, getDrag, hasDrag, isAgent, setDrag } from './drag'

function drag(a: Drag) {
  const data = new Map<string, string>()
  setDrag({ setData: (type, value) => void data.set(type, value) }, a)
  expect(hasDrag({ types: [...data.keys()] })).toBe(true)
  return getDrag({ getData: (type) => data.get(type) ?? '' }) as Drag
}

const quirino = { id: 'a1', responsavelId: 'p1', setorId: 's1' }
const agents = [quirino, { id: 'a2', responsavelId: null, setorId: null }]

describe('dragging in the org chart', () => {
  test('an agent dropped on a person changes who looks after it', () => {
    const a = drag({ tipo: 'agent', id: 'a1' })
    expect(isAgent(a)).toBe(true)
    expect(agentToChange(a, { responsavelId: 'p2' }, agents)).toBe(quirino)
    expect(agentToChange(a, { responsavelId: null }, agents)).toBe(quirino)
  })

  test('an agent dropped on a department changes department', () => {
    const a = drag({ tipo: 'agent', id: 'a1' })
    expect(agentToChange(a, { setorId: 's2' }, agents)).toBe(quirino)
    expect(agentToChange(a, { setorId: null }, agents)).toBe(quirino)
  })

  test('dropping where it already is changes nothing', () => {
    const a = drag({ tipo: 'agent', id: 'a1' })
    expect(agentToChange(a, { responsavelId: 'p1' }, agents)).toBeNull()
    expect(agentToChange(a, { setorId: 's1' }, agents)).toBeNull()
  })

  test('a department is not accepted by a person or by another department', () => {
    const s = drag({ tipo: 'setor', id: 'a1' })
    expect(isAgent(s)).toBe(false)
    expect(agentToChange(s, { responsavelId: 'p2' }, agents)).toBeNull()
    expect(agentToChange(s, { setorId: 's2' }, agents)).toBeNull()
  })

  test('something dragged from outside is ignored', () => {
    expect(hasDrag({ types: ['text/plain'] })).toBe(false)
    expect(getDrag({ getData: () => '' })).toBeNull()
  })
})
