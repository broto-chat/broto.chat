import { describe, expect, mock, test } from 'bun:test'
import { renderToString } from 'react-dom/server'

mock.module('react-native', () => ({
  Platform: { OS: 'ios' },
  AppState: { currentState: 'active', addEventListener: () => ({ remove: () => {} }) },
  Animated: {},
}))

const quadroOriginal = globalThis.requestAnimationFrame
globalThis.requestAnimationFrame = ((f: (t: number) => void) =>
  setTimeout(() => f(Date.now()), 1)) as unknown as typeof requestAnimationFrame

const { entraNosQuadros } = await import('./quadros.quente')
const { agoraEmSegundos, useQuadrosDoMascote } = await import('./quadros')

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))

let quadros = 0
function Tela() {
  useQuadrosDoMascote(() => quadros++, 60, true)
  return <p>ok</p>
}

describe('quadros do mascote', () => {
  test('chama a cada quadro com o tempo em segundos e para na saída', async () => {
    const tempos: number[] = []
    const sai = entraNosQuadros({ f: (t) => tempos.push(t), passo: 0, ultimo: 0 })
    await espera(30)
    sai()
    const ate = tempos.length
    expect(ate).toBeGreaterThan(1)
    expect(tempos.every((t) => t <= agoraEmSegundos())).toBe(true)
    await espera(20)
    expect(tempos.length).toBe(ate)
  })

  test('respeita o passo de quem ouve', async () => {
    let lento = 0
    let rapido = 0
    const saiLento = entraNosQuadros({ f: () => lento++, passo: 1000, ultimo: 0 })
    const saiRapido = entraNosQuadros({ f: () => rapido++, passo: 0, ultimo: 0 })
    await espera(30)
    saiLento()
    saiRapido()
    expect(rapido).toBeGreaterThan(lento)
  })

  test('nada roda durante o render', async () => {
    expect(renderToString(<Tela />)).toContain('ok')
    await espera(15)
    expect(quadros).toBe(0)
    globalThis.requestAnimationFrame = quadroOriginal
  })
})
