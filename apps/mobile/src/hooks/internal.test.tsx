import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { cleanupOf, useOnMount, useSync } from './internal'

let times = 0
function Screen() {
  useOnMount(() => times++)
  useSync(() => times++, ['a'])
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

describe('ganchos de ciclo e sincronia', () => {
  test('nada roda durante o render', () => {
    expect(renderToString(<Screen />)).toContain('ok')
    expect(times).toBe(0)
  })
})
