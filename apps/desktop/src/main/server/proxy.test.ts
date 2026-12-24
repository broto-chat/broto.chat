import { expect, test } from 'bun:test'
import { confiaNoProxy, entradaLocalLigada } from './proxy'

test('trusts the proxy only on tailscale and funnel', () => {
  expect(confiaNoProxy('tailscale')).toBe(true)
  expect(confiaNoProxy('funnel')).toBe(true)
  expect(confiaNoProxy('local')).toBe(false)
  expect(confiaNoProxy('endereco')).toBe(false)
})

test('signing in on this computer turns on only at local scope', () => {
  expect(entradaLocalLigada('local')).toBe(true)
  expect(entradaLocalLigada('tailscale')).toBe(false)
  expect(entradaLocalLigada('funnel')).toBe(false)
  expect(entradaLocalLigada('endereco')).toBe(false)
})
