import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { ErroConexaoVista } from './ErroConexao'

describe('connection error', () => {
  const h = renderToStaticMarkup(<ErroConexaoVista aoTentar={() => {}} />)
  test('title, hint and retry button', () => {
    expect(h).toContain('reach the server.')
    expect(h).toContain('Check that it is running.')
    expect(h).toContain('Try again')
  })
  test('uses the entry card without the garden', () => {
    expect(h).toContain('entrada-cartao')
    expect(h).not.toContain('jardim')
  })
})
