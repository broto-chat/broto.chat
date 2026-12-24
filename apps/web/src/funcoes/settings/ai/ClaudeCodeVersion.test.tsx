import { expect, test } from 'bun:test'
import { versionText } from './ClaudeCodeVersion'

test('the version text says what to do', () => {
  expect(versionText({ instalada: '2.1.348', maisNova: '2.1.352', atrasada: true })).toBe(
    'Version 2.1.348. 2.1.352 is out.',
  )
  expect(versionText({ instalada: '2.1.352', maisNova: '2.1.352', atrasada: false })).toBe(
    'Version 2.1.352, the latest.',
  )
  expect(versionText({ instalada: '2.1.352', maisNova: null, atrasada: false })).toBe('Version 2.1.352.')
  expect(versionText({ instalada: null, maisNova: '2.1.352', atrasada: false })).toBe(
    "Couldn't read the claude version on this machine.",
  )
})
