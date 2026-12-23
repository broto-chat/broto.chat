import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { limpezaDe, useAoDesmontar, useAoMontar, useSincroniza, useSincronizaAntesDePintar } from './interno'

let vezes = 0
function Tela() {
  useAoMontar(() => vezes++)
  useAoDesmontar(() => {
    vezes++
  })
  useSincroniza(() => vezes++, ['a'])
  useSincronizaAntesDePintar(() => vezes++, ['a'])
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

describe('lifecycle and sync hooks', () => {
  test('nothing runs during render', () => {
    expect(renderToString(<Tela />)).toContain('ok')
    expect(vezes).toBe(0)
  })
})
