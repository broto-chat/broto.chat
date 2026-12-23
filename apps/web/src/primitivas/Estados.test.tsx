import { describe, expect, test } from 'bun:test'
import '../comum/i18n'
import { renderToString } from 'react-dom/server'
import { Esqueleto, Falha } from './Estados'

describe('Esqueleto', () => {
  test('announces loading and has 3 lines', () => {
    const h = renderToString(<Esqueleto />)
    expect(h).toContain('role="status"')
    expect(h).toContain('aria-busy="true"')
    expect(h.match(/esqueleto-linha/g)?.length).toBe(3)
  })
})

describe('Falha', () => {
  test('is an alert and has the try again button', () => {
    const h = renderToString(<Falha aoTentar={() => {}} />)
    expect(h).toContain('role="alert"')
    expect(h).toContain('Try again')
  })

  test('uses its own classes and lets the title level be chosen', () => {
    const h = renderToString(<Falha aoTentar={() => {}} nivel="h3" />)
    expect(h).toContain('<h3 class="falha-titulo">')
    expect(h).toContain('class="falha-texto"')
  })
})
