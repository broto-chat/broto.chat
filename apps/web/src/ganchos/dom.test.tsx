import { describe, expect, test } from 'bun:test'
import { useRef } from 'react'
import { renderToString } from 'react-dom/server'
import {
  ajustaAltura,
  assinaMidia,
  casaMidia,
  listaDe,
  pertoDoFim,
  useAlturaDoTexto,
  useAoRedimensionar,
  useAtributo,
  useFoco,
  useMidia,
  useRolaAte,
  useSegueOFim,
  useVisivel,
} from './dom'

function Tela() {
  const ref = useRef<HTMLTextAreaElement>(null)
  const largo = useMidia('(min-width: 900px)')
  const visivel = useVisivel(ref, false)
  useAoRedimensionar(ref, () => {}, [])
  useAlturaDoTexto(ref, 'oi', 240)
  useFoco(() => ref.current, [])
  useRolaAte(() => ref.current, [], { block: 'nearest' })
  useRolaAte(() => [], [], { block: 'center' })
  useAtributo(() => ref.current, 'aria-describedby', 'x', [])
  useSegueOFim(ref, 3)
  return <textarea ref={ref} value={`${largo} ${visivel}`} readOnly />
}

describe('ajustaAltura', () => {
  const caixa = (altura: number) =>
    ({ style: { height: '' }, scrollHeight: altura }) as unknown as HTMLElement

  test('follows the content', () => {
    const el = caixa(90)
    ajustaAltura(el)
    expect(el.style.height).toBe('90px')
  })

  test('stops at the maximum', () => {
    const el = caixa(500)
    ajustaAltura(el, 240)
    expect(el.style.height).toBe('240px')
  })
})

describe('media without a browser', () => {
  test('does not match and subscribing does not break', () => {
    expect(casaMidia('(min-width: 1px)')).toBe(false)
    expect(() => assinaMidia('(min-width: 1px)', () => {})()).not.toThrow()
  })
})

describe('DOM hooks on render', () => {
  test('return the initial value without touching the DOM', () => {
    expect(renderToString(<Tela />)).toContain('false false')
  })
})

describe('listaDe e pertoDoFim', () => {
  test('one or many targets become a list', () => {
    expect(listaDe(null)).toEqual([])
    expect(listaDe([])).toEqual([])
    const um = { scrollIntoView: () => {} } as unknown as Element
    expect(listaDe(um)).toEqual([um])
    expect(listaDe([um, um])).toHaveLength(2)
  })

  test('near the end is the slack left to scroll', () => {
    expect(pertoDoFim({ scrollHeight: 1000, scrollTop: 700, clientHeight: 200 }, 160)).toBe(true)
    expect(pertoDoFim({ scrollHeight: 1000, scrollTop: 100, clientHeight: 200 }, 160)).toBe(false)
  })
})
