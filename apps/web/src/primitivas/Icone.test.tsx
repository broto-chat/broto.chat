import { expect, test } from 'bun:test'
import { renderToStaticMarkup } from 'react-dom/server'
import { Icone, iconeOu } from './Icone'

test('a name that came from outside and does not exist becomes the fallback icon', () => {
  expect(iconeOu('falhou', 'pontos')).toBe('falhou')
  expect(iconeOu('failed', 'pontos')).toBe('pontos')
  expect(iconeOu('constructor', 'pontos')).toBe('pontos')
})

test('failed and done have their own drawing, not the three dots', () => {
  const pontos = renderToStaticMarkup(<Icone nome="pontos" />)
  expect(renderToStaticMarkup(<Icone nome="falhou" />)).not.toBe(pontos)
  expect(renderToStaticMarkup(<Icone nome="feito" />)).not.toBe(pontos)
})
