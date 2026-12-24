import { describe, expect, test } from 'bun:test'
import { cardState, deviceId, deviceName, enabledIn, hasSupport, sortDevices } from './noticeRules'

const env = {
  temNotification: true,
  temServiceWorker: true,
  temPushManager: true,
  seguro: true,
  host: 'x.com',
}

describe('support', () => {
  test('requires all three APIs', () => {
    expect(hasSupport(env)).toBe(true)
    expect(hasSupport({ ...env, temPushManager: false })).toBe(false)
    expect(hasSupport({ ...env, temServiceWorker: false })).toBe(false)
    expect(hasSupport({ ...env, temNotification: false })).toBe(false)
  })
  test('http only on localhost', () => {
    expect(hasSupport({ ...env, seguro: false })).toBe(false)
    expect(hasSupport({ ...env, seguro: false, host: 'localhost' })).toBe(true)
  })
})

describe('card state', () => {
  test('no support wins', () => {
    expect(cardState({ suporte: false, permissao: 'denied', inscrito: true })).toBe('sem-suporte')
  })
  test('blocked, off and on', () => {
    expect(cardState({ suporte: true, permissao: 'denied', inscrito: false })).toBe('bloqueado')
    expect(cardState({ suporte: true, permissao: 'default', inscrito: false })).toBe('desligado')
    expect(cardState({ suporte: true, permissao: 'granted', inscrito: false })).toBe('desligado')
    expect(cardState({ suporte: true, permissao: 'granted', inscrito: true })).toBe('ligado')
  })
})

test("device id matches the server's (sha256, first 16)", async () => {
  expect(await deviceId('abc')).toBe('ba7816bf8f01cfea')
})

test('device name', () => {
  expect(
    deviceName('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120 Safari/537.36'),
  ).toBe('Chrome, Mac')
  expect(deviceName('Mozilla/5.0 (X11; Linux x86_64; rv:120.0) Gecko/20100101 Firefox/120.0')).toBe(
    'Firefox, Linux',
  )
  expect(deviceName('')).toBe('Browser')
})

test('date it was turned on', () => {
  const ms = new Date(2026, 11, 14, 9, 12).getTime()
  expect(enabledIn(ms, 'pt-BR')).toMatch(/^14 (de )?dez\.?, 09:12$/)
  expect(enabledIn(ms, 'en')).toMatch(/^Dec 14, 09:12$/)
})

test('the current one comes first and the app ones are left out', () => {
  const l = [
    { id: 'a', nome: 'A', app: false, criadoEm: 3 },
    { id: 'b', nome: 'B', app: false, criadoEm: 1 },
    { id: 'c', nome: 'C', app: true, criadoEm: 9 },
  ]
  expect(sortDevices(l, 'b').map((x) => x.id)).toEqual(['b', 'a'])
})
