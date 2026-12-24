import { describe, expect, test } from 'bun:test'
import { useRef } from 'react'
import { renderToString } from 'react-dom/server'
import { computePosition, useBubblePosition } from './bubble'

function Screen() {
  const ancora = useRef<HTMLButtonElement>(null)
  const bubble = useRef<HTMLDivElement>(null)
  const pos = useBubblePosition(true, ancora, bubble)
  return <p>{pos ? 'posto' : 'sem'}</p>
}

const window = { altura: 800, largura: 1200 }

describe('calculaPosicao', () => {
  test('with space, opens below the button', () => {
    const p = computePosition(
      { top: 100, bottom: 130, left: 50, width: 120 },
      { alto: 200, largo: 120 },
      window,
    )
    expect(p).toEqual({ top: 136, left: 50, minWidth: 120, acima: false })
  })

  test('without space below, flips up', () => {
    const p = computePosition(
      { top: 700, bottom: 730, left: 50, width: 120 },
      { alto: 200, largo: 120 },
      window,
    )
    expect(p.acima).toBe(true)
    expect(p.top).toBe(494)
  })

  test('does not overflow on the right', () => {
    const p = computePosition(
      { top: 100, bottom: 130, left: 1150, width: 40 },
      { alto: 100, largo: 300 },
      window,
    )
    expect(p.left).toBe(892)
  })
})

describe('usePosicaoDoBalao', () => {
  test('does not measure anything during render', () => {
    expect(renderToString(<Screen />)).toContain('sem')
  })
})
