import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { limpezaDe, useAoMontar, useSincroniza } from './internal'

let vezes = 0
function Tela() {
  useAoMontar(() => vezes++)
  useSincroniza(() => vezes++, ['a'])
  return <p>ok</p>
}

describe('limpezaDe', () => {
  test('only returns cleanup when it receives a function', () => {
    let limpou = 0
    limpezaDe(() => limpou++)?.()
    expect(limpou).toBe(1)
    expect(limpezaDe(3)).toBeUndefined()
  })
})

describe('ganchos de ciclo e sincronia', () => {
  test('nada roda durante o render', () => {
    expect(renderToString(<Tela />)).toContain('ok')
    expect(vezes).toBe(0)
  })
})
