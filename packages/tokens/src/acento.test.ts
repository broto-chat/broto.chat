import { describe, expect, test } from 'bun:test'
import { acentoDoTema, claro, contraste, coresDoWorkspace, escuro } from './index'

describe('workspace accent (ADR 0066)', () => {
  test('with no color, or with the usual blue, the theme stays as it is', () => {
    expect(acentoDoTema(null, 'claro')).toEqual({ acento: claro.acento, sobreAcento: claro.sobreAcento })
    expect(acentoDoTema('#1F6FE5', 'escuro')).toEqual({
      acento: escuro.acento,
      sobreAcento: escuro.sobreAcento,
    })
    expect(acentoDoTema('azul', 'escuro')).toEqual({ acento: escuro.acento, sobreAcento: escuro.sobreAcento })
  })

  test('every color, suggested or not, comes out readable in both themes', () => {
    const cores = [
      ...coresDoWorkspace.map((c) => c.hex),
      '#ffff00',
      '#ffffff',
      '#000000',
      '#ff0000',
      '#00ffcc',
    ]
    for (const hex of cores.slice(1))
      for (const tema of ['claro', 'escuro'] as const) {
        const base = tema === 'claro' ? claro : escuro
        const { acento, sobreAcento } = acentoDoTema(hex, tema)
        expect(contraste(acento, base.fundo)).toBeGreaterThanOrEqual(4.5)
        expect(contraste(acento, base.superficie)).toBeGreaterThanOrEqual(4.5)
        expect(contraste(acento, sobreAcento)).toBeGreaterThanOrEqual(4.5)
      }
  })

  test('touches only what is needed: a color that already passes stays the same', () => {
    expect(acentoDoTema('#4b5563', 'claro').acento).toBe('#4b5563')
    expect(acentoDoTema('#e8742a', 'escuro').acento).toBe('#e8742a')
  })
})
