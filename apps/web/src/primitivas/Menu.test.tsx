import { describe, expect, test } from 'bun:test'
import { ariaShortcut, menuIndex, shortcutLabel } from './Menu'

describe('indiceMenu', () => {
  test('arrows wrap around', () => {
    expect(menuIndex('ArrowDown', 2, 3)).toBe(0)
    expect(menuIndex('ArrowUp', 0, 3)).toBe(2)
  })
  test('Home and End go to the ends', () => {
    expect(menuIndex('Home', 1, 4)).toBe(0)
    expect(menuIndex('End', 1, 4)).toBe(3)
  })
  test('without items or another key it does not move', () => {
    expect(menuIndex('End', 0, 0)).toBeNull()
    expect(menuIndex('a', 0, 3)).toBeNull()
  })
})

describe('ariaAtalho', () => {
  test('on Mac, symbols become key names', () => {
    expect(ariaShortcut('⇧⌘N', true)).toBe('Shift+Meta+N')
    expect(ariaShortcut('⌘ k', true)).toBe('Meta+K')
  })
  test('on Windows and Linux, ⌘ becomes Control', () => {
    expect(ariaShortcut('⇧⌘N', false)).toBe('Control+Shift+N')
    expect(ariaShortcut('⌘ k', false)).toBe('Control+K')
  })
})

describe('rotuloAtalho', () => {
  test('on Mac, symbols in Mac order', () => {
    expect(shortcutLabel('⇧⌘N', true)).toBe('⇧⌘N')
    expect(shortcutLabel('⌘ ⇧ n', true)).toBe('⇧⌘N')
  })
  test('no Windows e no Linux, Ctrl+Shift', () => {
    expect(shortcutLabel('⇧⌘N', false)).toBe('Ctrl+Shift+N')
    expect(shortcutLabel('⌘K', false)).toBe('Ctrl+K')
  })
})
