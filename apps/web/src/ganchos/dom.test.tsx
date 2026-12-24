import { describe, expect, test } from 'bun:test'
import { useRef } from 'react'
import { renderToString } from 'react-dom/server'
import {
  adjustHeight,
  endNear,
  listOf,
  mediaMatches,
  signMedia,
  useAttribute,
  useFocus,
  useFollowEnd,
  useMedia,
  useOnResize,
  useScrollUntil,
  useTextHeight,
  useVisible,
} from './dom'

function Screen() {
  const ref = useRef<HTMLTextAreaElement>(null)
  const wide = useMedia('(min-width: 900px)')
  const visible = useVisible(ref, false)
  useOnResize(ref, () => {}, [])
  useTextHeight(ref, 'oi', 240)
  useFocus(() => ref.current, [])
  useScrollUntil(() => ref.current, [], { block: 'nearest' })
  useScrollUntil(() => [], [], { block: 'center' })
  useAttribute(() => ref.current, 'aria-describedby', 'x', [])
  useFollowEnd(ref, 3)
  return <textarea ref={ref} value={`${wide} ${visible}`} readOnly />
}

describe('ajustaAltura', () => {
  const inbox = (height: number) =>
    ({ style: { height: '' }, scrollHeight: height }) as unknown as HTMLElement

  test('follows the content', () => {
    const el = inbox(90)
    adjustHeight(el)
    expect(el.style.height).toBe('90px')
  })

  test('stops at the maximum', () => {
    const el = inbox(500)
    adjustHeight(el, 240)
    expect(el.style.height).toBe('240px')
  })
})

describe('media without a browser', () => {
  test('does not match and subscribing does not break', () => {
    expect(mediaMatches('(min-width: 1px)')).toBe(false)
    expect(() => signMedia('(min-width: 1px)', () => {})()).not.toThrow()
  })
})

describe('DOM hooks on render', () => {
  test('return the initial value without touching the DOM', () => {
    expect(renderToString(<Screen />)).toContain('false false')
  })
})

describe('listaDe e pertoDoFim', () => {
  test('one or many targets become a list', () => {
    expect(listOf(null)).toEqual([])
    expect(listOf([])).toEqual([])
    const um = { scrollIntoView: () => {} } as unknown as Element
    expect(listOf(um)).toEqual([um])
    expect(listOf([um, um])).toHaveLength(2)
  })

  test('near the end is the slack left to scroll', () => {
    expect(endNear({ scrollHeight: 1000, scrollTop: 700, clientHeight: 200 }, 160)).toBe(true)
    expect(endNear({ scrollHeight: 1000, scrollTop: 100, clientHeight: 200 }, 160)).toBe(false)
  })
})
