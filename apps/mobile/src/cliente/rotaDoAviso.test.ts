import { expect, test } from 'bun:test'
import { rotaDoAviso } from './rotaDoAviso'

test('tapping the notice opens the right screen', () => {
  expect(rotaDoAviso('/w/ws1/c/conv9')).toBe('/conversa/conv9')
  expect(rotaDoAviso('/w/ws1/caixa')).toBe('/caixa')
  expect(rotaDoAviso('/w/ws1/biblioteca')).toBe('/')
  expect(rotaDoAviso('https://outro.site/w/x/c/y')).toBe('/')
  expect(rotaDoAviso(undefined)).toBe('/')
})
