import { describe, expect, test } from 'bun:test'
import '../common/i18n'
import { renderToString } from 'react-dom/server'
import { Failure, Skeleton } from './States'

describe('Esqueleto', () => {
  test('announces loading and has 3 lines', () => {
    const h = renderToString(<Skeleton />)
    expect(h).toContain('role="status"')
    expect(h).toContain('aria-busy="true"')
    expect(h.match(/esqueleto-linha/g)?.length).toBe(3)
  })
})

describe('Falha', () => {
  test('is an alert and has the try again button', () => {
    const h = renderToString(<Failure aoTentar={() => {}} />)
    expect(h).toContain('role="alert"')
    expect(h).toContain('Try again')
  })

  test('uses its own classes and lets the title level be chosen', () => {
    const h = renderToString(<Failure aoTentar={() => {}} nivel="h3" />)
    expect(h).toContain('<h3 class="falha-titulo">')
    expect(h).toContain('class="falha-texto"')
  })
})
