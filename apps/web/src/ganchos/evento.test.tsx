import { describe, expect, test } from 'bun:test'
import { createRef } from 'react'
import { renderToString } from 'react-dom/server'
import { alvoDe, assina, useEvento } from './evento'

function Tela() {
  useEvento('janela', 'keydown', () => {})
  useEvento('documento', 'pointerdown', () => {}, { captura: true, ligado: false })
  return <p>ok</p>
}

describe('assina', () => {
  test('listens to the event and stops listening on cleanup', () => {
    const alvo = new EventTarget()
    let vezes = 0
    const para = assina(alvo, 'toque', () => vezes++)
    alvo.dispatchEvent(new Event('toque'))
    para()
    alvo.dispatchEvent(new Event('toque'))
    expect(vezes).toBe(1)
  })

  test('without a target does nothing', () => {
    expect(() => assina(null, 'toque', () => {})()).not.toThrow()
  })
})

describe('alvoDe', () => {
  test('an empty ref has no target', () => {
    expect(alvoDe(createRef<EventTarget>())).toBeNull()
  })

  test('a ref with an element returns the element', () => {
    const alvo = new EventTarget()
    expect(alvoDe({ current: alvo })).toBe(alvo)
  })
})

describe('useEvento', () => {
  test('does not touch the DOM during render', () => {
    expect(renderToString(<Tela />)).toContain('ok')
  })
})
