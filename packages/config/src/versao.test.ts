import { expect, test } from 'bun:test'
import desktop from '../../../apps/desktop/package.json'
import { VERSAO } from './index'

test('the product version matches the desktop app version', () => {
  expect(VERSAO).toBe(desktop.version)
})
