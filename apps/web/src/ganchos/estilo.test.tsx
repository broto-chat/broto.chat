import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { poeEstilo, useEstiloNaPagina } from './estilo'

function Tela() {
  useEstiloNaPagina('acento', ':root { --x: 1 }')
  return <p>ok</p>
}

describe('poeEstilo', () => {
  test('without css or without a page, does nothing and cleanup does not break', () => {
    expect(() => poeEstilo('acento', null)()).not.toThrow()
    expect(() => poeEstilo('acento', ':root {}')()).not.toThrow()
  })
})

describe('useEstiloNaPagina', () => {
  test('does not touch the page during render', () => {
    expect(renderToString(<Tela />)).toContain('ok')
  })
})
