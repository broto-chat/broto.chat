import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { cleanupOf, useOnMount, useOnUnmount, useSync, useSyncBeforePaint } from './internal'

let times = 0
function Screen() {
  useOnMount(() => times++)
  useOnUnmount(() => {
    times++
  })
  useSync(() => times++, ['a'])
  useSyncBeforePaint(() => times++, ['a'])
  return <p>ok</p>
}

describe('limpezaDe', () => {
  test('only returns cleanup when it receives a function', () => {
    let cleared = 0
    cleanupOf(() => cleared++)?.()
    expect(cleared).toBe(1)
    expect(cleanupOf(3)).toBeUndefined()
  })
})

describe('lifecycle and sync hooks', () => {
  test('nothing runs during render', () => {
    expect(renderToString(<Screen />)).toContain('ok')
    expect(times).toBe(0)
  })
})
