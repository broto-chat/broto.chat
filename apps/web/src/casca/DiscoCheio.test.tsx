import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { CartaoDiscoCheio } from './DiscoCheio'

describe('full disk screen', () => {
  test('says how much is left, that nothing was lost and when it comes back', () => {
    const h = renderToStaticMarkup(
      <CartaoDiscoCheio
        disco={{ travado: true, livre: 1.5 * 1024 ** 3, destravaCom: 3 * 1024 ** 3 }}
        conferir={() => {}}
      />,
    )
    expect(h).toContain('role="alertdialog"')
    expect(h).toContain('1.5 GB left')
    expect(h).toContain('Nothing was lost')
    expect(h).toContain('3.0 GB')
    expect(h).toContain('Check again')
  })

  test('without the space reading, it does not invent a number', () => {
    const h = renderToStaticMarkup(
      <CartaoDiscoCheio disco={{ travado: true, livre: null }} conferir={() => {}} />,
    )
    expect(h).not.toContain('left.')
    expect(h).toContain('The server&#x27;s disk is full')
  })
})
