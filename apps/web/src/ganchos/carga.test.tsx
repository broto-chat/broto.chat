import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { comecaCarga, useCarrega } from './carga'

let buscas = 0
function Tela() {
  useCarrega(() => buscas++, ['ws'], { aviso: () => true, aCada: 1000 })
  return <p>ok</p>
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe('comecaCarga', () => {
  test('fetches right away and again on every notice', () => {
    let vezes = 0
    let avisa = () => {}
    const para = comecaCarga(() => vezes++, {
      ouve: (r) => {
        avisa = r
        return () => {
          avisa = () => {}
        }
      },
    })
    avisa()
    expect(vezes).toBe(2)
    para()
    avisa()
    expect(vezes).toBe(2)
  })

  test('alive becomes false after cleanup', () => {
    let vivo = () => true
    const para = comecaCarga((v) => {
      vivo = v
    })
    expect(vivo()).toBe(true)
    para()
    expect(vivo()).toBe(false)
  })

  test('with a delay, fetches only after the time and cleanup cancels', async () => {
    let vezes = 0
    const para = comecaCarga(() => vezes++, { espera: 15 })
    expect(vezes).toBe(0)
    await espera(30)
    expect(vezes).toBe(1)
    para()
    let outra = 0
    comecaCarga(() => outra++, { espera: 15 })()
    await espera(30)
    expect(outra).toBe(0)
  })

  test('aCada repeats until cleanup', async () => {
    let vezes = 0
    const para = comecaCarga(() => vezes++, { aCada: 10 })
    await espera(35)
    para()
    const ate = vezes
    expect(ate).toBeGreaterThanOrEqual(3)
    await espera(25)
    expect(vezes).toBe(ate)
  })
})

describe('useCarrega', () => {
  test('does not fetch during render', () => {
    expect(renderToString(<Tela />)).toContain('ok')
    expect(buscas).toBe(0)
  })
})
