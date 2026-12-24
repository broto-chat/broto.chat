import { afterAll, expect, test } from 'bun:test'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { temporaryFolder } from '@broto/types/temporary'
import { macApps, notarizationResult } from './notarizaMac'

const root = temporaryFolder('notariza-mac-')
afterAll(() => rmSync(root, { recursive: true, force: true }))

/** A build with the requested apps and zips, as empacota.ts leaves it. */
function build(apps: string[], zips: string[]) {
  const b = temporaryFolder('build-')
  for (const arch of apps)
    mkdirSync(join(b, 'pacote', `broto.chat-darwin-${arch}`, 'broto.chat.app'), { recursive: true })
  mkdirSync(join(b, 'pacote', 'broto.chat-win32-x64'), { recursive: true })
  for (const name of zips) writeFileSync(join(b, name), 'zip')
  return b
}

const ZIPS = ['broto.chat-0.3.0-mac-arm64.zip', 'broto.chat-0.3.0-mac-x64.zip']

test('finds both Mac apps and the zip of each, named as empacota.ts names them', () => {
  const b = build(['x64', 'arm64'], [...ZIPS, 'broto.chat-0.3.0-windows-x64.zip'])
  expect(macApps(b, '0.3.0')).toEqual([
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
  expect(() => macApps(build(['x64'], ZIPS), '0.3.0')).toThrow('arm64')
})

test('fails when the zip of one architecture is missing', () => {
  expect(() => macApps(build(['arm64', 'x64'], [ZIPS[0] as string]), '0.3.0')).toThrow('x64')
})

test('fails with a Mac zip that belongs to no app in the build', () => {
  const b = build(['arm64', 'x64'], [...ZIPS, 'broto.chat-0.2.9-mac-arm64.zip'])
  expect(() => macApps(b, '0.3.0')).toThrow('no app')
})

test('fails without a build', () => {
  expect(() => macApps(join(root, 'nada'), '0.3.0')).toThrow('missing')
})

test('reads the notarytool response', () => {
  expect(notarizationResult('{"id":"abc-1","status":"Accepted","message":"ok"}')).toEqual({
    id: 'abc-1',
    aceito: true,
    status: 'Accepted',
  })
  expect(notarizationResult('{"id":"abc-2","status":"Invalid"}').aceito).toBe(false)
  expect(notarizationResult('{}')).toEqual({ id: '', aceito: false, status: 'unknown' })
  expect(() => notarizationResult('Error: HTTP 401')).toThrow('JSON')
})
