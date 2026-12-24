import { expect, test } from 'bun:test'
import { localSignInEnabled, trustProxy } from './proxy'

test('trusts the proxy only on tailscale and funnel', () => {
  expect(trustProxy('tailscale')).toBe(true)
  expect(trustProxy('funnel')).toBe(true)
  expect(trustProxy('local')).toBe(false)
  expect(trustProxy('endereco')).toBe(false)
})

test('signing in on this computer turns on only at local scope', () => {
  expect(localSignInEnabled('local')).toBe(true)
  expect(localSignInEnabled('tailscale')).toBe(false)
  expect(localSignInEnabled('funnel')).toBe(false)
  expect(localSignInEnabled('endereco')).toBe(false)
})
