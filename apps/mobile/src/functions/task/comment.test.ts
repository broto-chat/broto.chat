import { describe, expect, test } from 'bun:test'
import { sendComment } from './comment'

function field(start: string) {
  let value = start
  return {
    set: (next: (current: string) => string) => {
      value = next(value)
    },
    type: (text: string) => {
      value = text
    },
    read: () => value,
  }
}

describe('task comment', () => {
  test('the field empties while the comment goes and stays empty once it is sent', async () => {
    const f = field('looks good')
    const result = await sendComment('looks good', f.set, async (text) => {
      expect(f.read()).toBe('')
      return text
    })
    expect(result).toBe('looks good')
    expect(f.read()).toBe('')
  })

  test('a comment that was not sent goes back to the field, with the error', async () => {
    const f = field('looks good')
    const sending = sendComment('looks good', f.set, () => Promise.reject(new Error('no network')))
    await expect(sending).rejects.toThrow('no network')
    expect(f.read()).toBe('looks good')
  })

  test('what was typed while it was going is not overwritten', async () => {
    const f = field('looks good')
    const sending = sendComment('looks good', f.set, async () => {
      f.type('and one more thing')
      throw new Error('no network')
    })
    await expect(sending).rejects.toThrow('no network')
    expect(f.read()).toBe('looks good and one more thing')
  })
})
