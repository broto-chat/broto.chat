import { expect, test } from 'bun:test'
import { medidaDe } from './escala'

test('the scale follows the system', () => {
  expect(medidaDe('corpo', 'ios')).toEqual({ fontSize: 17, lineHeight: 22, fontWeight: '400' })
  expect(medidaDe('corpo', 'android').fontSize).toBe(16)
  expect(medidaDe('tituloGrande', 'ios').fontSize).toBe(34)
  expect(medidaDe('nomeConversa', 'ios')).toMatchObject({ fontSize: 17.5, fontWeight: '600' })
  expect(medidaDe('destaque', 'android').fontWeight).toBe('500')
  expect(medidaDe('nota', 'ios', '600').fontWeight).toBe('600')
})
