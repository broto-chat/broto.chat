import { afterAll, expect, test } from 'bun:test'
import { mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { temporaryFolder } from '@broto/types/temporary'
import { appPieces, entitlementsFor, NOTCH_HELPER, signatureOrder, takesEntitlements } from './macSignature'

const root = temporaryFolder('assinatura-mac-')
afterAll(() => rmSync(root, { recursive: true, force: true }))

const MACHO = Buffer.from([0xcf, 0xfa, 0xed, 0xfe, 0, 0, 0, 0])
const UNIVERSAL = Buffer.from([0xca, 0xfe, 0xba, 0xbe, 0, 0, 0, 2])

function file(path: string, content: Buffer | string) {
  mkdirSync(join(path, '..'), { recursive: true })
  writeFileSync(path, content)
}

/** An app shaped like what @electron/packager generates, with the notch helper and the Bun server. */
function fakeApp(): string {
  const app = join(temporaryFolder('app-'), 'broto.chat.app')
  const c = join(app, 'Contents')
  file(join(c, 'MacOS', 'broto.chat'), MACHO)
  file(join(c, 'Info.plist'), '<plist/>')
  const fw = join(c, 'Frameworks', 'Electron Framework.framework')
  file(join(fw, 'Versions', 'A', 'Electron Framework'), MACHO)
  file(join(fw, 'Versions', 'A', 'Libraries', 'libffmpeg.dylib'), MACHO)
  file(join(fw, 'Versions', 'A', 'Helpers', 'chrome_crashpad_handler'), MACHO)
  // framework symlinks: they must not become duplicate pieces
  symlinkSync('A', join(fw, 'Versions', 'Current'))
  symlinkSync('Versions/Current/Libraries', join(fw, 'Libraries'))
  file(join(c, 'Frameworks', 'broto.chat Helper.app', 'Contents', 'MacOS', 'broto.chat Helper'), MACHO)
  file(join(c, 'Resources', NOTCH_HELPER), UNIVERSAL)
  file(join(c, 'Resources', 'servidor', 'broto-servidor'), MACHO)
  file(join(c, 'Resources', 'start', 'broto-pet.js'), 'console.log(1)')
  file(join(c, 'Resources', 'app.asar'), 'asar')
  return app
}

test('finds each piece with code once, without following links or picking up the main executable separately', () => {
  const app = fakeApp()
  const names = appPieces(app).map((p) => `${p.tipo} ${relative(app, p.caminho) || '.'}`)
  expect(names.sort()).toEqual(
    [
      'pacote .',
      'pacote Contents/Frameworks/Electron Framework.framework',
      'biblioteca Contents/Frameworks/Electron Framework.framework/Versions/A/Libraries/libffmpeg.dylib',
      'executavel Contents/Frameworks/Electron Framework.framework/Versions/A/Helpers/chrome_crashpad_handler',
      'pacote Contents/Frameworks/broto.chat Helper.app',
      `executavel Contents/Resources/${NOTCH_HELPER}`,
      'executavel Contents/Resources/servidor/broto-servidor',
    ].sort(),
  )
})

test('signs inside out: nothing comes after what contains it, and the app comes last', () => {
  const app = fakeApp()
  const order = appPieces(app).map((p) => p.caminho)
  expect(order.at(-1)).toBe(app)
  for (const [i, p] of order.entries())
    for (const after of order.slice(i + 1)) expect(after.startsWith(`${p}/`)).toBe(false)
  const fw = order.findIndex((p) => p.endsWith('Electron Framework.framework'))
  expect(order.findIndex((p) => p.endsWith('libffmpeg.dylib'))).toBeLessThan(fw)
  expect(order.findIndex((p) => p.endsWith(NOTCH_HELPER))).toBeLessThan(order.length - 1)
})

test('the order is stable and does not repeat the app', () => {
  const app = '/x/a.app'
  const pieces = [
    { caminho: '/x/a.app', tipo: 'pacote' as const },
    { caminho: '/x/a.app/Contents/Resources/b', tipo: 'executavel' as const },
    { caminho: '/x/a.app/Contents/Resources/a', tipo: 'executavel' as const },
  ]
  expect(signatureOrder(app, pieces).map((p) => p.caminho)).toEqual([
    '/x/a.app/Contents/Resources/a',
    '/x/a.app/Contents/Resources/b',
    '/x/a.app',
  ])
})

test('the notch helper, libraries and frameworks do not get the app entitlements', () => {
  expect(
    takesEntitlements({ caminho: `/a.app/Contents/Resources/${NOTCH_HELPER}`, tipo: 'executavel' }),
  ).toBe(false)
  expect(takesEntitlements({ caminho: '/a.app/x/libffmpeg.dylib', tipo: 'biblioteca' })).toBe(false)
  expect(takesEntitlements({ caminho: '/a.app/Contents/Frameworks/E.framework', tipo: 'pacote' })).toBe(false)
  expect(takesEntitlements({ caminho: '/a.app', tipo: 'pacote' })).toBe(true)
  expect(takesEntitlements({ caminho: '/a.app/Contents/Frameworks/H.app', tipo: 'pacote' })).toBe(true)
  expect(
    takesEntitlements({ caminho: '/a.app/Contents/Resources/servidor/broto-servidor', tipo: 'executavel' }),
  ).toBe(true)
})

test('Developer ID uses entitlements without disabling library validation; ad-hoc keeps it disabled', () => {
  const resources = join(import.meta.dir, '..', 'resources')
  const adhoc = readFileSync(entitlementsFor(resources, '-'), 'utf8')
  const devid = readFileSync(entitlementsFor(resources, 'Developer ID Application: X (ABCDE12345)'), 'utf8')
  expect(adhoc).toContain('com.apple.security.cs.disable-library-validation')
  expect(devid).not.toContain('com.apple.security.cs.disable-library-validation')
  for (const key of ['allow-jit', 'allow-unsigned-executable-memory', 'audio-input', 'apple-events'])
    expect(devid).toContain(key)
})
