import { describe, expect, test } from 'bun:test'
import { computerView } from './computerView'

describe('computerView', () => {
  test('sem máquina não é carregamento', () => {
    expect(computerView(undefined)).toBe('none')
  })

  test('máquina fora do ar ou sem tela não é carregamento', () => {
    expect(computerView({ estado: 'disconnected', sistema: null })).toBe('off')
    expect(computerView({ estado: 'connected', sistema: null })).toBe('noScreen')
  })

  test('com tela mostra a tela', () => {
    expect(computerView({ estado: 'connected', sistema: { tela: true } })).toBe('screen')
  })
})
