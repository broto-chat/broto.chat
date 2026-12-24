import { describe, expect, test } from 'bun:test'
import '../common/i18n'
import { renderToString } from 'react-dom/server'
import { UsageBar, usageLevel } from './UsageBar'

describe('nivelDoUso', () => {
  test('separates free, ok, near and at the cap', () => {
    expect(usageLevel(5, null)).toBe('livre')
    expect(usageLevel(5, 10)).toBe('ok')
    expect(usageLevel(8, 10)).toBe('perto')
    expect(usageLevel(10, 10)).toBe('no-teto')
    expect(usageLevel(12, 10)).toBe('no-teto')
    expect(usageLevel(0, 0)).toBe('no-teto')
    expect(usageLevel(5, 10, 0.5)).toBe('perto')
  })
})

describe('BarraUso', () => {
  test('is a progressbar with values and state text', () => {
    const h = renderToString(<UsageBar rotulo="Daily runs" usado={9} teto={10} />)
    expect(h).toContain('role="progressbar"')
    expect(h).toContain('aria-valuenow="90"')
    expect(h).toContain('aria-valuemax="100"')
    expect(h).toContain('9 of 10')
    expect(h).toContain('Near the cap')
    expect(h).toContain('nivel-perto')
  })

  test('at the cap says it in text, not only in color', () => {
    const h = renderToString(<UsageBar rotulo="Monthly spend" usado={30} teto={20} />)
    expect(h).toContain('Stopped at the cap')
    expect(h).toContain('aria-valuenow="100"')
  })

  test('cap 0 is a full bar and keeps the "of 0"', () => {
    const h = renderToString(<UsageBar rotulo="Monthly spend" usado={0} teto={0} />)
    expect(h).toContain('0 of 0')
    expect(h).toContain('Stopped at the cap')
    expect(h).toContain('aria-valuenow="100"')
    expect(h).toContain('width:100%')
  })

  test('without a cap it draws no track', () => {
    const h = renderToString(<UsageBar rotulo="Monthly spend" usado={3} teto={null} />)
    expect(h).not.toContain('progressbar')
    expect(h).toContain('No cap')
  })

  test('error is an alert with try again, without pulling focus', () => {
    const h = renderToString(<UsageBar rotulo="Monthly spend" erro aoTentar={() => {}} />)
    expect(h).toContain('role="alert"')
    expect(h).toContain('Try again')
    expect(h).not.toContain('falha-titulo')
  })

  test('empty, loading and error', () => {
    expect(renderToString(<UsageBar rotulo="Monthly spend" />)).toContain('Nothing used yet')
    expect(renderToString(<UsageBar rotulo="Monthly spend" carregando />)).toContain('aria-busy="true"')
    expect(renderToString(<UsageBar rotulo="Monthly spend" erro aoTentar={() => {}} />)).toContain(
      'role="alert"',
    )
  })
})
