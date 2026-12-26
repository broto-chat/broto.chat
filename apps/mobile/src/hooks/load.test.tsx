import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { startLoad, useLoad } from './load'

let searches = 0
function Screen() {
  useLoad(() => searches++, ['a'])
  return <p>ok</p>
}

describe('comecaCarga', () => {
  test('busca na largada e deixa de estar viva na limpeza', () => {
    let alive: () => boolean = () => false
    let times = 0
    const target = startLoad((v) => {
      times++
      alive = v
    })
    expect(times).toBe(1)
    expect(alive()).toBe(true)
    target()
    expect(alive()).toBe(false)
  })

  test('a response that arrives after cleanup is not used', async () => {
    let used = false
    const target = startLoad((alive) =>
      Promise.resolve().then(() => {
        if (alive()) used = true
      }),
    )
    target()
    await Promise.resolve()
    await Promise.resolve()
    expect(used).toBe(false)
  })

  test('nada busca durante o render', () => {
    expect(renderToString(<Screen />)).toContain('ok')
    expect(searches).toBe(0)
  })
})
