import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import {
  comecaAte,
  comecaDepois,
  comecaIntervalo,
  useAte,
  useDepois,
  useIntervalo,
  useRelogio,
} from './tempo'

let disparos = 0
function Tela() {
  useIntervalo(() => disparos++, 5, true)
  useDepois(() => disparos++, 5, ['a'])
  useAte(() => disparos++, 0)
  useRelogio()
  return <p>ok</p>
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe('comecaIntervalo', () => {
  test('repeats and stops on cleanup', async () => {
    let vezes = 0
    const para = comecaIntervalo(() => vezes++, 10)
    await espera(35)
    para()
    const ate = vezes
    expect(ate).toBeGreaterThanOrEqual(2)
    await espera(25)
    expect(vezes).toBe(ate)
  })

  test('immediate runs right at the start', () => {
    let vezes = 0
    comecaIntervalo(() => vezes++, 1000, true)()
    expect(vezes).toBe(1)
  })

  test('without a time it stays idle', async () => {
    let vezes = 0
    comecaIntervalo(() => vezes++, null, true)()
    await espera(15)
    expect(vezes).toBe(0)
  })
})

describe('comecaDepois', () => {
  test('runs once after the time', async () => {
    let vezes = 0
    comecaDepois(() => vezes++, 10)
    await espera(30)
    expect(vezes).toBe(1)
  })

  test('cleanup cancels', async () => {
    let vezes = 0
    comecaDepois(() => vezes++, 10)()
    comecaDepois(() => vezes++, null)()
    await espera(25)
    expect(vezes).toBe(0)
  })
})

describe('comecaAte', () => {
  test('fires at the set time, counted from now', async () => {
    let vezes = 0
    comecaAte(() => vezes++, 1000, 990)
    await espera(30)
    expect(vezes).toBe(1)
  })

  test('a time already past fires right away, and cleanup cancels', async () => {
    let vezes = 0
    comecaAte(() => vezes++, 1, 5000)
    comecaAte(() => vezes++, 5000, 0)()
    comecaAte(() => vezes++, null)()
    await espera(20)
    expect(vezes).toBe(1)
  })
})

describe('useIntervalo, useDepois e useAte', () => {
  test('do not fire during render', async () => {
    expect(renderToString(<Tela />)).toContain('ok')
    await espera(20)
    expect(disparos).toBe(0)
  })
})
