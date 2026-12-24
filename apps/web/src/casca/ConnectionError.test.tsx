import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { ConnectionErrorView } from './ConnectionError'

describe('connection error', () => {
  const h = renderToStaticMarkup(<ConnectionErrorView aoTentar={() => {}} />)
  test('title, hint and retry button', () => {
    expect(h).toContain('reach the server.')
    expect(h).toContain('Check that it is running.')
    expect(h).toContain('Try again')
  })
  test('while retrying, the button says so and is disabled', () => {
    const busy = renderToStaticMarkup(<ConnectionErrorView aoTentar={() => {}} tentando />)
    expect(busy).toContain('Trying…')
    expect(busy).toContain('disabled=""')
    expect(h).not.toContain('disabled')
  })
  test('uses the entry card without the garden', () => {
    expect(h).toContain('entrada-cartao')
    expect(h).not.toContain('jardim')
  })
})
