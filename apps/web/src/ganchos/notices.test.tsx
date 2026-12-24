import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { useNotices } from './notices'

let times = 0
function Screen() {
  useNotices(() => times++)
  return <p>ok</p>
}

describe('useAvisos', () => {
  test('does not subscribe during render', () => {
    expect(renderToString(<Screen />)).toContain('ok')
    expect(times).toBe(0)
  })
})
