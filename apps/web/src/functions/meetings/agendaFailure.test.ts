import { describe, expect, test } from 'bun:test'
import { agendaFailure } from './agendaFailure'

describe('return from the calendar', () => {
  test('the reason never comes from the address', () => {
    expect(agendaFailure(new URLSearchParams('agenda=erro&motivo=call%200800'), '')).toBe('')
  })

  test('an unknown code brings no notice', () => {
    expect(agendaFailure(new URLSearchParams('agenda=other&motivo=x'), '')).toBeNull()
  })
})
