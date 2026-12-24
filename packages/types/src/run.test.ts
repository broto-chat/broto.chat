import { describe, expect, test } from 'bun:test'
import { runStatesFilter } from './run'

describe('runStatesFilter', () => {
  test('no filter when the query is missing or empty', () => {
    expect(runStatesFilter(undefined)).toBeUndefined()
    expect(runStatesFilter('')).toBeUndefined()
  })

  test('keeps the current state names', () => {
    expect(runStatesFilter('queued,running,waiting')).toEqual(['queued', 'running', 'waiting'])
  })

  test('accepts the old names sent by apps not yet updated', () => {
    expect(runStatesFilter('na_fila,rodando,esperando')).toEqual(['queued', 'running', 'waiting'])
    expect(runStatesFilter('rodando,running, esperando')).toEqual(['running', 'waiting'])
  })

  test('drops names that are not run states', () => {
    expect(runStatesFilter('running,qualquer,,')).toEqual(['running'])
    expect(runStatesFilter('qualquer')).toEqual([])
  })
})
