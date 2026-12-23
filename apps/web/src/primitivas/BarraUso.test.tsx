import { describe, expect, test } from 'bun:test'
import '../comum/i18n'
import { renderToString } from 'react-dom/server'
import { BarraUso, nivelDoUso } from './BarraUso'

describe('nivelDoUso', () => {
  test('separates free, ok, near and at the cap', () => {
    expect(nivelDoUso(5, null)).toBe('livre')
    expect(nivelDoUso(5, 10)).toBe('ok')
    expect(nivelDoUso(8, 10)).toBe('perto')
    expect(nivelDoUso(10, 10)).toBe('no-teto')
    expect(nivelDoUso(12, 10)).toBe('no-teto')
    expect(nivelDoUso(0, 0)).toBe('no-teto')
    expect(nivelDoUso(5, 10, 0.5)).toBe('perto')
  })
})

describe('BarraUso', () => {
  test('is a progressbar with values and state text', () => {
    const h = renderToString(<BarraUso rotulo="Daily runs" usado={9} teto={10} />)
    expect(h).toContain('role="progressbar"')
    expect(h).toContain('aria-valuenow="90"')
    expect(h).toContain('aria-valuemax="100"')
    expect(h).toContain('9 of 10')
    expect(h).toContain('Near the cap')
    expect(h).toContain('nivel-perto')
  })

  test('at the cap says it in text, not only in color', () => {
    const h = renderToString(<BarraUso rotulo="Monthly spend" usado={30} teto={20} />)
    expect(h).toContain('Stopped at the cap')
    expect(h).toContain('aria-valuenow="100"')
  })

  test('cap 0 is a full bar and keeps the "of 0"', () => {
    const h = renderToString(<BarraUso rotulo="Monthly spend" usado={0} teto={0} />)
    expect(h).toContain('0 of 0')
    expect(h).toContain('Stopped at the cap')
    expect(h).toContain('aria-valuenow="100"')
    expect(h).toContain('width:100%')
  })

  test('without a cap it draws no track', () => {
    const h = renderToString(<BarraUso rotulo="Monthly spend" usado={3} teto={null} />)
    expect(h).not.toContain('progressbar')
    expect(h).toContain('No cap')
  })

  test('error is an alert with try again, without pulling focus', () => {
    const h = renderToString(<BarraUso rotulo="Monthly spend" erro aoTentar={() => {}} />)
    expect(h).toContain('role="alert"')
    expect(h).toContain('Try again')
    expect(h).not.toContain('falha-titulo')
  })

  test('empty, loading and error', () => {
    expect(renderToString(<BarraUso rotulo="Monthly spend" />)).toContain('Nothing used yet')
    expect(renderToString(<BarraUso rotulo="Monthly spend" carregando />)).toContain('aria-busy="true"')
    expect(renderToString(<BarraUso rotulo="Monthly spend" erro aoTentar={() => {}} />)).toContain(
      'role="alert"',
    )
  })
})
