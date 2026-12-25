import { describe, expect, test } from 'bun:test'
import { movesInside, wrapTarget } from './tabTrap'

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

describe('movesInside', () => {
  const order = ['title', 'first', 'note', 'last']
  const precedes = (el: string, at: string) => order.indexOf(el) < order.indexOf(at)
  const controls = ['first', 'last']

  test('Shift+Tab from the title, with nothing before it, wraps to the last control', () => {
    expect(movesInside(controls, 'title', true, precedes)).toBe(false)
    expect(wrapTarget(controls, 'title', true)).toBe('last')
  })

  test('the browser moves when there is a control to go to', () => {
    expect(movesInside(controls, 'title', false, precedes)).toBe(true)
    expect(movesInside(controls, 'note', true, precedes)).toBe(true)
  })
})
