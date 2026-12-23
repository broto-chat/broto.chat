import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { useAvisos } from './avisos'

let vezes = 0
function Tela() {
  useAvisos(() => vezes++)
  return <p>ok</p>
}

describe('useAvisos', () => {
  test('does not subscribe during render', () => {
    expect(renderToString(<Tela />)).toContain('ok')
    expect(vezes).toBe(0)
  })
})
