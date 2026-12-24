import { describe, expect, test } from 'bun:test'
import { shownItem } from './shownItem'

const one = { chave: 'one' }
const two = { chave: 'two' }

describe('item shown in the inbox preview', () => {
  test('starts with the first of the list', () => {
    expect(shownItem([one, two], null)).toBe(one)
    expect(shownItem([], null)).toBeNull()
  })

  test('a new request at the top does not replace the one on screen', () => {
    const shown = shownItem([one], null)
    expect(shownItem([two, one], shown?.chave ?? null)).toBe(one)
  })

  test('goes to the first when the one on screen leaves the list', () => {
    expect(shownItem([two], 'one')).toBe(two)
  })
})
