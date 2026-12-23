import { afterAll, expect, test } from 'bun:test'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { appsDoMac, resultadoDaNotarizacao } from './notarizaMac'

const raiz = pastaTemporaria('notariza-mac-')
afterAll(() => rmSync(raiz, { recursive: true, force: true }))

/** A build with the requested apps and zips, as empacota.ts leaves it. */
function build(apps: string[], zips: string[]) {
  const b = pastaTemporaria('build-')
  for (const arch of apps)
    mkdirSync(join(b, 'pacote', `broto.chat-darwin-${arch}`, 'broto.chat.app'), { recursive: true })
  mkdirSync(join(b, 'pacote', 'broto.chat-win32-x64'), { recursive: true })
  for (const nome of zips) writeFileSync(join(b, nome), 'zip')
  return b
}

const ZIPS = ['broto.chat-0.3.0-mac-arm64.zip', 'broto.chat-0.3.0-mac-x64.zip']

test('finds both Mac apps and the zip of each, named as empacota.ts names them', () => {
  const b = build(['x64', 'arm64'], [...ZIPS, 'broto.chat-0.3.0-windows-x64.zip'])
  expect(appsDoMac(b, '0.3.0')).toEqual([
    {
      arch: 'arm64',
      app: join(b, 'pacote', 'broto.chat-darwin-arm64', 'broto.chat.app'),
      zip: join(b, 'broto.chat-0.3.0-mac-arm64.zip'),
    },
    {
      arch: 'x64',
      app: join(b, 'pacote', 'broto.chat-darwin-x64', 'broto.chat.app'),
      zip: join(b, 'broto.chat-0.3.0-mac-x64.zip'),
    },
  ])
})

test('fails when the arm64 app is gone and only the zip is left (never publishes without notarizing)', () => {
  expect(() => appsDoMac(build(['x64'], ZIPS), '0.3.0')).toThrow('arm64')
})

test('fails when the zip of one architecture is missing', () => {
  expect(() => appsDoMac(build(['arm64', 'x64'], [ZIPS[0] as string]), '0.3.0')).toThrow('x64')
})

test('fails with a Mac zip that belongs to no app in the build', () => {
  const b = build(['arm64', 'x64'], [...ZIPS, 'broto.chat-0.2.9-mac-arm64.zip'])
  expect(() => appsDoMac(b, '0.3.0')).toThrow('no app')
})

test('fails without a build', () => {
  expect(() => appsDoMac(join(raiz, 'nada'), '0.3.0')).toThrow('missing')
})

test('reads the notarytool response', () => {
  expect(resultadoDaNotarizacao('{"id":"abc-1","status":"Accepted","message":"ok"}')).toEqual({
    id: 'abc-1',
    aceito: true,
    status: 'Accepted',
  })
  expect(resultadoDaNotarizacao('{"id":"abc-2","status":"Invalid"}').aceito).toBe(false)
  expect(resultadoDaNotarizacao('{}')).toEqual({ id: '', aceito: false, status: 'unknown' })
  expect(() => resultadoDaNotarizacao('Error: HTTP 401')).toThrow('JSON')
})
