import { describe, expect, test } from 'bun:test'
import { loadState } from './loadState'

describe('load state', () => {
  test('a failure wins over old data, no data is loading, empty data is ready', () => {
    expect(loadState(null, true)).toBe('failed')
    expect(loadState([], true)).toBe('failed')
    expect(loadState(null, false)).toBe('loading')
    expect(loadState([], false)).toBe('ready')
  })
})
