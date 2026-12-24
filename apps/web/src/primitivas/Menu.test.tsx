import { describe, expect, test } from 'bun:test'
import { ariaAtalho, indiceMenu, rotuloAtalho } from './Menu'

describe('indiceMenu', () => {
  test('arrows wrap around', () => {
    expect(indiceMenu('ArrowDown', 2, 3)).toBe(0)
    expect(indiceMenu('ArrowUp', 0, 3)).toBe(2)
  })
  test('Home and End go to the ends', () => {
    expect(indiceMenu('Home', 1, 4)).toBe(0)
    expect(indiceMenu('End', 1, 4)).toBe(3)
  })
  test('without items or another key it does not move', () => {
    expect(indiceMenu('End', 0, 0)).toBeNull()
    expect(indiceMenu('a', 0, 3)).toBeNull()
  })
})

describe('ariaAtalho', () => {
  test('on Mac, symbols become key names', () => {
    expect(ariaAtalho('⇧⌘N', true)).toBe('Shift+Meta+N')
    expect(ariaAtalho('⌘ k', true)).toBe('Meta+K')
  })
  test('on Windows and Linux, ⌘ becomes Control', () => {
    expect(ariaAtalho('⇧⌘N', false)).toBe('Control+Shift+N')
    expect(ariaAtalho('⌘ k', false)).toBe('Control+K')
  })
})

describe('rotuloAtalho', () => {
  test('on Mac, symbols in Mac order', () => {
    expect(rotuloAtalho('⇧⌘N', true)).toBe('⇧⌘N')
    expect(rotuloAtalho('⌘ ⇧ n', true)).toBe('⇧⌘N')
  })
  test('no Windows e no Linux, Ctrl+Shift', () => {
    expect(rotuloAtalho('⇧⌘N', false)).toBe('Ctrl+Shift+N')
    expect(rotuloAtalho('⌘K', false)).toBe('Ctrl+K')
    expect(rotuloAtalho('⌘F', false)).toBe('Ctrl+F')
  })
})
