import { describe, expect, test } from 'bun:test'
import { compareVersions, versionNotice } from './versions'

test('compares versions', () => {
  expect(compareVersions('1.2.0', '1.10.0')).toBeLessThan(0)
  expect(compareVersions('2.0', '2.0.0')).toBe(0)
  expect(compareVersions('1.0.1-rc1', '1.0.0')).toBeGreaterThan(0)
})

test('an old app warns the server', () => {
  const a = versionNotice('0.5.0', { versao: '0.9.0', versaoMinimaApp: '0.8.0' })
  expect(a?.quem).toBe('app')
  expect(a?.texto).toBe('This app (0.5.0) is too old for this server. Update to version 0.8.0 or newer.')
})

test('an old server for the app warns and says who acts', () => {
  const a = versionNotice('0.9.0', { versao: '0.3.0' }, '0.5.0')
  expect(a?.quem).toBe('servidor')
  expect(a?.texto).toBe(
    'The server (0.3.0) is too old for this app. Whoever looks after it needs to update to version 0.5.0 or newer.',
  )
})

test('an old server without the field does not break or warn for nothing', () => {
  expect(versionNotice('0.9.0', { versao: '0.3.0' })).toBeNull()
  expect(versionNotice('0.9.0', {})).toBeNull()
})

describe('compareSemver and channels', () => {
  test('a prerelease comes before the stable one and beta.2 after beta.1', async () => {
    const {
      compareSemver: comparaSemver,
      isReleasePre: ehPreLancamento,
      validChannel: canalValido,
    } = await import('./versions')
    expect(comparaSemver('0.3.0-beta.1', '0.3.0')).toBeLessThan(0)
    expect(comparaSemver('0.3.0', '0.3.0-beta.9')).toBeGreaterThan(0)
    expect(comparaSemver('0.3.0-beta.2', '0.3.0-beta.1')).toBeGreaterThan(0)
    expect(comparaSemver('0.3.0-beta.10', '0.3.0-beta.9')).toBeGreaterThan(0)
    expect(comparaSemver('v0.3.0-beta.1', '0.2.9')).toBeGreaterThan(0)
    expect(comparaSemver('0.3.0', 'v0.3.0')).toBe(0)
    expect(ehPreLancamento('v0.3.0-beta.1')).toBe(true)
    expect(ehPreLancamento('v0.3.0')).toBe(false)
    expect(canalValido('beta')).toBe(true)
    expect(canalValido('nightly')).toBe(false)
  })
})
