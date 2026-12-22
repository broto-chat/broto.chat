import { describe, expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { CartaoDiscoCheio } from './DiscoCheio'

describe('tela de disco cheio', () => {
  test('diz quanto sobra, que nada se perdeu e com quanto volta', () => {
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

  test('sem a leitura do espaço, não inventa número', () => {
    const h = renderToStaticMarkup(
      <CartaoDiscoCheio disco={{ travado: true, livre: null }} conferir={() => {}} />,
    )
    expect(h).not.toContain('left.')
    expect(h).toContain('The server&#x27;s disk is full')
  })
})
