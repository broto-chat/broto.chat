import { describe, expect, test } from 'bun:test'
import { useRef } from 'react'
import { renderToString } from 'react-dom/server'
import { closesPanel, useSidePanel } from './panel'

const free = { key: 'Escape', defaultPrevented: false, floating: false, ownEscape: false }

function Panel() {
  const ref = useRef<HTMLElement>(null)
  useSidePanel(ref, { close: () => {}, enter: true, entry: 'h2', fallback: 'button' })
  return <aside ref={ref}>ok</aside>
}

describe('closesPanel', () => {
  test('a free Escape closes the panel', () => {
    expect(closesPanel(free)).toBe(true)
  })

  test('another key, or an Escape somebody else used, leaves the panel open', () => {
    expect(closesPanel({ ...free, key: 'Enter' })).toBe(false)
    expect(closesPanel({ ...free, defaultPrevented: true })).toBe(false)
    expect(closesPanel({ ...free, floating: true })).toBe(false)
    expect(closesPanel({ ...free, ownEscape: true })).toBe(false)
  })
})

describe('useSidePanel', () => {
  test('does not touch the DOM during a server render', () => {
    expect(renderToString(<Panel />)).toContain('ok')
  })
})
