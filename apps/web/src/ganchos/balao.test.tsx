import { describe, expect, test } from 'bun:test'
import { useRef } from 'react'
import { renderToString } from 'react-dom/server'
import { calculaPosicao, usePosicaoDoBalao } from './balao'

function Tela() {
  const ancora = useRef<HTMLButtonElement>(null)
  const balao = useRef<HTMLDivElement>(null)
  const pos = usePosicaoDoBalao(true, ancora, balao)
  return <p>{pos ? 'posto' : 'sem'}</p>
}

const janela = { altura: 800, largura: 1200 }

describe('calculaPosicao', () => {
  test('with space, opens below the button', () => {
    const p = calculaPosicao(
      { top: 100, bottom: 130, left: 50, width: 120 },
      { alto: 200, largo: 120 },
      janela,
    )
    expect(p).toEqual({ top: 136, left: 50, minWidth: 120, acima: false })
  })

  test('without space below, flips up', () => {
    const p = calculaPosicao(
      { top: 700, bottom: 730, left: 50, width: 120 },
      { alto: 200, largo: 120 },
      janela,
    )
    expect(p.acima).toBe(true)
    expect(p.top).toBe(494)
  })

  test('does not overflow on the right', () => {
    const p = calculaPosicao(
      { top: 100, bottom: 130, left: 1150, width: 40 },
      { alto: 100, largo: 300 },
      janela,
    )
    expect(p.left).toBe(892)
  })
})

describe('usePosicaoDoBalao', () => {
  test('does not measure anything during render', () => {
    expect(renderToString(<Tela />)).toContain('sem')
  })
})
