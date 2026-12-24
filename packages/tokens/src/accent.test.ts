import { describe, expect, test } from 'bun:test'
import { contrast, dark, lightMode, themeAccent, workspaceColors } from './index'

describe('workspace accent (ADR 0066)', () => {
  test('with no color, or with the usual blue, the theme stays as it is', () => {
    expect(themeAccent(null, 'claro')).toEqual({
      acento: lightMode.acento,
      sobreAcento: lightMode.sobreAcento,
    })
    expect(themeAccent('#1F6FE5', 'escuro')).toEqual({
      acento: dark.acento,
      sobreAcento: dark.sobreAcento,
    })
    expect(themeAccent('azul', 'escuro')).toEqual({ acento: dark.acento, sobreAcento: dark.sobreAcento })
  })

  test('every color, suggested or not, comes out readable in both themes', () => {
    const colors = [
      ...workspaceColors.map((c) => c.hex),
      '#ffff00',
      '#ffffff',
      '#000000',
      '#ff0000',
      '#00ffcc',
    ]
    for (const hex of colors.slice(1))
      for (const theme of ['claro', 'escuro'] as const) {
        const base = theme === 'claro' ? lightMode : dark
        const { acento, sobreAcento } = themeAccent(hex, theme)
        expect(contrast(acento, base.fundo)).toBeGreaterThanOrEqual(4.5)
        expect(contrast(acento, base.superficie)).toBeGreaterThanOrEqual(4.5)
        expect(contrast(acento, sobreAcento)).toBeGreaterThanOrEqual(4.5)
      }
  })

  test('touches only what is needed: a color that already passes stays the same', () => {
    expect(themeAccent('#4b5563', 'claro').acento).toBe('#4b5563')
    expect(themeAccent('#e8742a', 'escuro').acento).toBe('#e8742a')
  })
})
