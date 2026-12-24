import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { startLoad, useLoad } from './load'

let searches = 0
function Screen() {
  useLoad(() => searches++, ['ws'], { aviso: () => true, aCada: 1000 })
  return <p>ok</p>
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe('comecaCarga', () => {
  test('fetches right away and again on every notice', () => {
    let times = 0
    let notify = () => {}
    const target = startLoad(() => times++, {
      ouve: (r) => {
        notify = r
        return () => {
          notify = () => {}
        }
      },
    })
    notify()
    expect(times).toBe(2)
    target()
    notify()
    expect(times).toBe(2)
  })

  test('alive becomes false after cleanup', () => {
    let alive = () => true
    const target = startLoad((v) => {
      alive = v
    })
    expect(alive()).toBe(true)
    target()
    expect(alive()).toBe(false)
  })

  test('with a delay, fetches only after the time and cleanup cancels', async () => {
    let times = 0
    const target = startLoad(() => times++, { espera: 15 })
    expect(times).toBe(0)
    await wait(30)
    expect(times).toBe(1)
    target()
    let other = 0
    startLoad(() => other++, { espera: 15 })()
    await wait(30)
    expect(other).toBe(0)
  })

  test('aCada repeats until cleanup', async () => {
    let times = 0
    const target = startLoad(() => times++, { aCada: 10 })
    await wait(35)
    target()
    const until = times
    expect(until).toBeGreaterThanOrEqual(3)
    await wait(25)
    expect(times).toBe(until)
  })
})

describe('useCarrega', () => {
  test('does not fetch during render', () => {
    expect(renderToString(<Screen />)).toContain('ok')
    expect(searches).toBe(0)
  })
})
