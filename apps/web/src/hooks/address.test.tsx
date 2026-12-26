import { describe, expect, test } from 'bun:test'
import { renderToString } from 'react-dom/server'
import { hashPath, readRollback, useAddressRollback, useRouteFromHash } from './address'

function Screen() {
  useAddressRollback(() => true)
  useRouteFromHash('w1', true, () => {})
  return <p>ok</p>
}

describe('caminhoDaHash', () => {
  test('a hash with a path becomes a workspace route', () => {
    expect(hashPath('#/c/abc', 'w1')).toBe('/w/w1/c/abc')
    expect(hashPath('#/', 'w1')).toBe('/w/w1')
    expect(hashPath('#%2Fsettings', 'w1')).toBe('/w/w1/settings')
  })

  test('a hash without a slash is not a route', () => {
    expect(hashPath('#bilhete=1', 'w1')).toBeNull()
    expect(hashPath('', 'w1')).toBeNull()
  })
})

describe('leVolta', () => {
  test('the handler says whether the address stays clean', () => {
    const search = new URLSearchParams('agenda=ligada')
    expect(readRollback(({ busca: b }) => b.has('agenda'), { busca: search, hash: '' })).toBe(true)
    expect(readRollback(({ hash }) => Boolean(hash), { busca: search, hash: '' })).toBe(false)
  })
})

describe('address hooks', () => {
  test('do not read the address during render', () => {
    expect(renderToString(<Screen />)).toContain('ok')
  })
})
