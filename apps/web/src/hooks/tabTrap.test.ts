import { describe, expect, test } from 'bun:test'
import { wrapTarget } from './tabTrap'

const list = ['first', 'middle', 'last']

describe('wrapTarget', () => {
  test('wraps at both ends', () => {
    expect(wrapTarget(list, 'last', false)).toBe('first')
    expect(wrapTarget(list, 'first', true)).toBe('last')
  })

  test('brings back a focus that is outside', () => {
    expect(wrapTarget(list, 'elsewhere', false)).toBe('first')
    expect(wrapTarget(list, null, true)).toBe('last')
  })

  test('in the middle the browser moves by itself', () => {
    expect(wrapTarget(list, 'middle', false)).toBeNull()
    expect(wrapTarget([], null, false)).toBeNull()
  })
})
