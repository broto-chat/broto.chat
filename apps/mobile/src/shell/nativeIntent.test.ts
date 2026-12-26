import { expect, test } from 'bun:test'
import { redirectSystemPath } from './nativeIntent'

test('a deep link written for an older app opens the renamed screen', () => {
  const go = (path: string) => redirectSystemPath({ path, initial: true })
  expect(go('broto://conversa/c1')).toBe('broto://conversation/c1')
  expect(go('/caixa')).toBe('/inbox')
  expect(go('/agente/a1')).toBe('/agent/a1')
  expect(go('/conversation/c1')).toBe('/conversation/c1')
  expect(go('/')).toBe('/')
})
