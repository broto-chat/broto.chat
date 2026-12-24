import { expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { Icon, iconOr } from './Icon'

test('a name that came from outside and does not exist becomes the fallback icon', () => {
  expect(iconOr('falhou', 'pontos')).toBe('falhou')
  expect(iconOr('failed', 'pontos')).toBe('pontos')
  expect(iconOr('constructor', 'pontos')).toBe('pontos')
})

test('failed and done have their own drawing, not the three dots', () => {
  const pontos = renderToStaticMarkup(<Icon nome="pontos" />)
  expect(renderToStaticMarkup(<Icon nome="falhou" />)).not.toBe(pontos)
  expect(renderToStaticMarkup(<Icon nome="feito" />)).not.toBe(pontos)
})
