import { describe, expect, mock, test } from 'bun:test'
import { renderToString } from 'react-dom/server'

mock.module('react-native', () => ({
  Platform: { OS: 'ios' },
  AppState: { currentState: 'active', addEventListener: () => ({ remove: () => {} }) },
  Animated: {},
}))

const originalFrame = globalThis.requestAnimationFrame
globalThis.requestAnimationFrame = ((f: (t: number) => void) =>
  setTimeout(() => f(Date.now()), 1)) as unknown as typeof requestAnimationFrame

const { enterInFrames } = await import('./frames.hot')
const { agoraEmSegundos, useMascotFrames } = await import('./frames')

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

let quadros = 0
function Screen() {
  useMascotFrames(() => quadros++, 60, true)
  return <p>ok</p>
}

describe('mascot frames', () => {
  test('calls on every frame with the time in seconds and stops on exit', async () => {
    const times: number[] = []
    const exit = enterInFrames({ f: (t) => times.push(t), passo: 0, ultimo: 0 })
    await wait(30)
    exit()
    const until = times.length
    expect(until).toBeGreaterThan(1)
    expect(times.every((t) => t <= agoraEmSegundos())).toBe(true)
    await wait(20)
    expect(times.length).toBe(until)
  })

  test('respeita o passo de quem ouve', async () => {
    let slow = 0
    let quick = 0
    const exitSlow = enterInFrames({ f: () => slow++, passo: 1000, ultimo: 0 })
    const exitQuick = enterInFrames({ f: () => quick++, passo: 0, ultimo: 0 })
    await wait(30)
    exitSlow()
    exitQuick()
    expect(quick).toBeGreaterThan(slow)
  })

  test('nada roda durante o render', async () => {
    expect(renderToString(<Screen />)).toContain('ok')
    await wait(15)
    expect(quadros).toBe(0)
    globalThis.requestAnimationFrame = originalFrame
  })
})
