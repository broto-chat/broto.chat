import { describe, expect, test } from 'bun:test'
import { createShortcut, SETTLE_MS } from './shortcut'

const press = (key: string, repeat = false) => ({ key, repeat })

function onScreen(target: string) {
  let time = 0
  const shortcut = createShortcut(() => time)
  shortcut.aim(target)
  time += SETTLE_MS
  return { shortcut, wait: (ms: number) => (time += ms) }
}

describe('A and R shortcuts', () => {
  test('one press decides the request that was already on screen', () => {
    const { shortcut } = onScreen('one')
    expect(shortcut.decision(press('a'), false)).toBe('approved')
    expect(shortcut.decision(press('A'), false)).toBe('approved')
    expect(shortcut.decision(press('r'), false)).toBe('declined')
    expect(shortcut.decision(press('x'), false)).toBeNull()
  })

  test.each(['a', 'r'])('holding %s decides only the first request', (key) => {
    const { shortcut, wait } = onScreen('one')
    expect(shortcut.decision(press(key), false)).not.toBeNull()
    shortcut.aim('two')
    wait(SETTLE_MS * 5)
    expect(shortcut.decision(press(key, true), false)).toBeNull()
  })

  test('a request that just became the target does not accept the key', () => {
    const { shortcut, wait } = onScreen('one')
    shortcut.aim('two')
    expect(shortcut.decision(press('a'), false)).toBeNull()
    wait(SETTLE_MS - 1)
    expect(shortcut.decision(press('r'), false)).toBeNull()
    wait(1)
    expect(shortcut.decision(press('a'), false)).toBe('approved')
  })

  test('aiming at the same request again does not restart the wait', () => {
    const { shortcut } = onScreen('one')
    shortcut.aim('one')
    expect(shortcut.decision(press('a'), false)).toBe('approved')
  })

  test('losing the target and getting it back restarts the wait', () => {
    const { shortcut } = onScreen('one')
    shortcut.aim(null)
    expect(shortcut.decision(press('a'), false)).toBeNull()
    shortcut.aim('one')
    expect(shortcut.decision(press('a'), false)).toBeNull()
  })

  test('an irreversible request is never approved by the key', () => {
    const { shortcut } = onScreen('one')
    expect(shortcut.decision(press('a'), true)).toBeNull()
    expect(shortcut.decision(press('r'), true)).toBe('declined')
  })
})
