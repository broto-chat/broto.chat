import { describe, expect, test } from 'bun:test'
import { createRef } from 'react'
import { renderToString } from 'react-dom/server'
import { sign, targetOf, useEvent } from './event'

function Screen() {
  useEvent('janela', 'keydown', () => {})
  useEvent('documento', 'pointerdown', () => {}, { captura: true, ligado: false })
  return <p>ok</p>
}

describe('assina', () => {
  test('listens to the event and stops listening on cleanup', () => {
    const alvo = new EventTarget()
    let times = 0
    const para = sign(alvo, 'toque', () => times++)
    alvo.dispatchEvent(new Event('toque'))
    para()
    alvo.dispatchEvent(new Event('toque'))
    expect(times).toBe(1)
  })

  test('without a target does nothing', () => {
    expect(() => sign(null, 'toque', () => {})()).not.toThrow()
  })
})

describe('alvoDe', () => {
  test('an empty ref has no target', () => {
    expect(targetOf(createRef<EventTarget>())).toBeNull()
  })

  test('a ref with an element returns the element', () => {
    const target = new EventTarget()
    expect(targetOf({ current: target })).toBe(target)
  })
})

describe('useEvento', () => {
  test('does not touch the DOM during render', () => {
    expect(renderToString(<Screen />)).toContain('ok')
  })
})
