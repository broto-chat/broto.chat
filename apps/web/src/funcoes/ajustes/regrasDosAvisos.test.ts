import { describe, expect, test } from 'bun:test'
import {
  estadoDoCartao,
  idDoAparelho,
  ligadoEm,
  nomeDoAparelho,
  ordenaAparelhos,
  temSuporte,
} from './regrasDosAvisos'

const amb = {
  temNotification: true,
  temServiceWorker: true,
  temPushManager: true,
  seguro: true,
  host: 'x.com',
}

describe('support', () => {
  test('requires all three APIs', () => {
    expect(temSuporte(amb)).toBe(true)
    expect(temSuporte({ ...amb, temPushManager: false })).toBe(false)
    expect(temSuporte({ ...amb, temServiceWorker: false })).toBe(false)
    expect(temSuporte({ ...amb, temNotification: false })).toBe(false)
  })
  test('http only on localhost', () => {
    expect(temSuporte({ ...amb, seguro: false })).toBe(false)
    expect(temSuporte({ ...amb, seguro: false, host: 'localhost' })).toBe(true)
  })
})

describe('card state', () => {
  test('no support wins', () => {
    expect(estadoDoCartao({ suporte: false, permissao: 'denied', inscrito: true })).toBe('sem-suporte')
  })
  test('blocked, off and on', () => {
    expect(estadoDoCartao({ suporte: true, permissao: 'denied', inscrito: false })).toBe('bloqueado')
    expect(estadoDoCartao({ suporte: true, permissao: 'default', inscrito: false })).toBe('desligado')
    expect(estadoDoCartao({ suporte: true, permissao: 'granted', inscrito: false })).toBe('desligado')
    expect(estadoDoCartao({ suporte: true, permissao: 'granted', inscrito: true })).toBe('ligado')
  })
})

test("device id matches the server's (sha256, first 16)", async () => {
  expect(await idDoAparelho('abc')).toBe('ba7816bf8f01cfea')
})

test('device name', () => {
  expect(
    nomeDoAparelho(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/120 Safari/537.36',
    ),
  ).toBe('Chrome, Mac')
  expect(nomeDoAparelho('Mozilla/5.0 (X11; Linux x86_64; rv:120.0) Gecko/20100101 Firefox/120.0')).toBe(
    'Firefox, Linux',
  )
  expect(nomeDoAparelho('')).toBe('Browser')
})

test('date it was turned on', () => {
  const ms = new Date(2026, 11, 14, 9, 12).getTime()
  expect(ligadoEm(ms, 'pt-BR')).toMatch(/^14 (de )?dez\.?, 09:12$/)
  expect(ligadoEm(ms, 'en')).toMatch(/^Dec 14, 09:12$/)
})

test('the current one comes first and the app ones are left out', () => {
  const l = [
    { id: 'a', nome: 'A', app: false, criadoEm: 3 },
    { id: 'b', nome: 'B', app: false, criadoEm: 1 },
    { id: 'c', nome: 'C', app: true, criadoEm: 9 },
  ]
  expect(ordenaAparelhos(l, 'b').map((x) => x.id)).toEqual(['b', 'a'])
})
