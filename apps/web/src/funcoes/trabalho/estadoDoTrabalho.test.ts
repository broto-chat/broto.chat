import { describe, expect, test } from 'bun:test'
import { estadoDoTrabalho } from './estadoDoTrabalho'

describe('estadoDoTrabalho', () => {
  test('work in progress gets its own label and color', () => {
    expect(estadoDoTrabalho('running')).toEqual({ rotulo: 'work.operation.state.running', papel: 'ao-vivo' })
    expect(estadoDoTrabalho('waiting')).toEqual({ rotulo: 'work.operation.state.waiting', papel: 'atencao' })
    expect(estadoDoTrabalho('queued')).toEqual({ rotulo: 'work.operation.state.queued', papel: 'neutro' })
  })

  test('finished work has no live label', () => {
    expect(estadoDoTrabalho('ready')).toBeNull()
    expect(estadoDoTrabalho('failed')).toBeNull()
  })
})
