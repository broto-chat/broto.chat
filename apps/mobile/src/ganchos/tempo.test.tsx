import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { comecaDepois, comecaIntervalo, useDepois, useIntervalo } from './tempo'

let disparos = 0
function Tela() {
  useIntervalo(() => disparos++, 5, true, ['a'])
  useDepois(() => disparos++, 5, ['a'])
  return <p>ok</p>
}

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe('comecaIntervalo', () => {
  test('repete e para na limpeza', async () => {
    let vezes = 0
    const para = comecaIntervalo(() => vezes++, 10)
    await espera(35)
    para()
    const ate = vezes
    expect(ate).toBeGreaterThanOrEqual(2)
    await espera(25)
    expect(vezes).toBe(ate)
  })

  test('imediato roda já na largada', () => {
    let vezes = 0
    comecaIntervalo(() => vezes++, 1000, true)()
    expect(vezes).toBe(1)
  })

  test('sem tempo fica parado, nem a largada roda', async () => {
    let vezes = 0
    comecaIntervalo(() => vezes++, null, true)()
    await espera(15)
    expect(vezes).toBe(0)
  })
})

describe('comecaDepois', () => {
  test('roda uma vez depois do tempo', async () => {
    let vezes = 0
    comecaDepois(() => vezes++, 10)
    await espera(30)
    expect(vezes).toBe(1)
  })

  test('a limpeza cancela', async () => {
    let vezes = 0
    comecaDepois(() => vezes++, 10)()
    await espera(25)
    expect(vezes).toBe(0)
  })
})

describe('ganchos de tempo', () => {
  test('nada roda durante o render', async () => {
    expect(renderToString(<Tela />)).toContain('ok')
    await espera(15)
    expect(disparos).toBe(0)
  })
})
