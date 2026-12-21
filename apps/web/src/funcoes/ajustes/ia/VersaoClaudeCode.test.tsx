import { expect, test } from 'bun:test'
import { textoDaVersao } from './VersaoClaudeCode'

test('o texto da versão diz o que fazer', () => {
  expect(textoDaVersao({ instalada: '2.1.348', maisNova: '2.1.352', atrasada: true })).toBe(
    'Version 2.1.348. 2.1.352 is out.',
  )
  expect(textoDaVersao({ instalada: '2.1.352', maisNova: '2.1.352', atrasada: false })).toBe(
    'Version 2.1.352, the latest.',
  )
  expect(textoDaVersao({ instalada: '2.1.352', maisNova: null, atrasada: false })).toBe('Version 2.1.352.')
  expect(textoDaVersao({ instalada: null, maisNova: '2.1.352', atrasada: false })).toBe(
    "Couldn't read the claude version on this machine.",
  )
})
