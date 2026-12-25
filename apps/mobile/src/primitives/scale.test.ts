import { expect, test } from 'bun:test'
import { measureOf } from './scale'

test('the scale follows the system', () => {
  expect(measureOf('corpo', 'ios')).toEqual({ fontSize: 17, lineHeight: 22, fontWeight: '400' })
  expect(measureOf('corpo', 'android').fontSize).toBe(16)
  expect(measureOf('tituloGrande', 'ios').fontSize).toBe(34)
  expect(measureOf('nomeConversa', 'ios')).toMatchObject({ fontSize: 17.5, fontWeight: '600' })
  expect(measureOf('destaque', 'android').fontWeight).toBe('500')
  expect(measureOf('nota', 'ios', '600').fontWeight).toBe('600')
})
