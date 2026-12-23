import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { comecaCarga, useCarrega } from './carga'

let buscas = 0
function Tela() {
  useCarrega(() => buscas++, ['a'])
  return <p>ok</p>
}

describe('comecaCarga', () => {
  test('busca na largada e deixa de estar viva na limpeza', () => {
    let vivo: () => boolean = () => false
    let vezes = 0
    const para = comecaCarga((v) => {
      vezes++
      vivo = v
    })
    expect(vezes).toBe(1)
    expect(vivo()).toBe(true)
    para()
    expect(vivo()).toBe(false)
  })

  test('a response that arrives after cleanup is not used', async () => {
    let usada = false
    const para = comecaCarga((vivo) =>
      Promise.resolve().then(() => {
        if (vivo()) usada = true
      }),
    )
    para()
    await Promise.resolve()
    await Promise.resolve()
    expect(usada).toBe(false)
  })

  test('nada busca durante o render', () => {
    expect(renderToString(<Tela />)).toContain('ok')
    expect(buscas).toBe(0)
  })
})
