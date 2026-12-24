import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { putStyle, usePageStyle } from './style'

function Screen() {
  usePageStyle('acento', ':root { --x: 1 }')
  return <p>ok</p>
}

describe('poeEstilo', () => {
  test('without css or without a page, does nothing and cleanup does not break', () => {
    expect(() => putStyle('acento', null)()).not.toThrow()
    expect(() => putStyle('acento', ':root {}')()).not.toThrow()
  })
})

describe('useEstiloNaPagina', () => {
  test('does not touch the page during render', () => {
    expect(renderToString(<Screen />)).toContain('ok')
  })
})
