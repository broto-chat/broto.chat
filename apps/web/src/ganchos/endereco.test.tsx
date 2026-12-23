import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { caminhoDaHash, leVolta, useRotaPelaHash, useVoltaNoEndereco } from './endereco'

function Tela() {
  useVoltaNoEndereco(() => true)
  useRotaPelaHash('w1', true, () => {})
  return <p>ok</p>
}

describe('caminhoDaHash', () => {
  test('a hash with a path becomes a workspace route', () => {
    expect(caminhoDaHash('#/c/abc', 'w1')).toBe('/w/w1/c/abc')
    expect(caminhoDaHash('#/', 'w1')).toBe('/w/w1')
    expect(caminhoDaHash('#%2Fajustes', 'w1')).toBe('/w/w1/ajustes')
  })

  test('a hash without a slash is not a route', () => {
    expect(caminhoDaHash('#bilhete=1', 'w1')).toBeNull()
    expect(caminhoDaHash('', 'w1')).toBeNull()
  })
})

describe('leVolta', () => {
  test('the handler says whether the address stays clean', () => {
    const busca = new URLSearchParams('agenda=ligada')
    expect(leVolta(({ busca: b }) => b.has('agenda'), { busca, hash: '' })).toBe(true)
    expect(leVolta(({ hash }) => Boolean(hash), { busca, hash: '' })).toBe(false)
  })
})

describe('address hooks', () => {
  test('do not read the address during render', () => {
    expect(renderToString(<Tela />)).toContain('ok')
  })
})
