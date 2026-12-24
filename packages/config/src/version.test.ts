import { expect, test } from 'bun:test'
import desktop from '../../../apps/desktop/package.json'
import { VERSION } from './index'

test('the product version matches the desktop app version', () => {
  expect(VERSION).toBe(desktop.version)
})
