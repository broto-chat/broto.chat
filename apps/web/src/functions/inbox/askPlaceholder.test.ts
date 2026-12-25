import { expect, test } from 'bun:test'
import { inbox } from '../../common/i18n/catalogs/pt-BR/inbox'
import { askPlaceholderKey } from './askPlaceholder'

test('the home field shortens its hint below the breakpoint', () => {
  expect(askPlaceholderKey(true)).toBe('inbox.ask.placeholder')
  expect(inbox[askPlaceholderKey(false)]).toBe('Peça algo')
})
