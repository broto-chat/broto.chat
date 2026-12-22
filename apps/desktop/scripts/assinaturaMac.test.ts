import { afterAll, expect, test } from 'bun:test'
import { mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import {
  AJUDANTE_NOTCH,
  entitlementsPara,
  levaEntitlements,
  ordemDeAssinatura,
  pecasDoApp,
} from './assinaturaMac'

const raiz = pastaTemporaria('assinatura-mac-')
afterAll(() => rmSync(raiz, { recursive: true, force: true }))

const MACHO = Buffer.from([0xcf, 0xfa, 0xed, 0xfe, 0, 0, 0, 0])
const UNIVERSAL = Buffer.from([0xca, 0xfe, 0xba, 0xbe, 0, 0, 0, 2])

function arquivo(caminho: string, conteudo: Buffer | string) {
  mkdirSync(join(caminho, '..'), { recursive: true })
  writeFileSync(caminho, conteudo)
}

/** An app shaped like what @electron/packager generates, with the notch helper and the Bun server. */
function appFalso(): string {
  const app = join(pastaTemporaria('app-'), 'broto.chat.app')
  const c = join(app, 'Contents')
  arquivo(join(c, 'MacOS', 'broto.chat'), MACHO)
  arquivo(join(c, 'Info.plist'), '<plist/>')
  const fw = join(c, 'Frameworks', 'Electron Framework.framework')
  arquivo(join(fw, 'Versions', 'A', 'Electron Framework'), MACHO)
  arquivo(join(fw, 'Versions', 'A', 'Libraries', 'libffmpeg.dylib'), MACHO)
  arquivo(join(fw, 'Versions', 'A', 'Helpers', 'chrome_crashpad_handler'), MACHO)
  // framework symlinks: they must not become duplicate pieces
  symlinkSync('A', join(fw, 'Versions', 'Current'))
  symlinkSync('Versions/Current/Libraries', join(fw, 'Libraries'))
  arquivo(join(c, 'Frameworks', 'broto.chat Helper.app', 'Contents', 'MacOS', 'broto.chat Helper'), MACHO)
  arquivo(join(c, 'Resources', AJUDANTE_NOTCH), UNIVERSAL)
  arquivo(join(c, 'Resources', 'servidor', 'broto-servidor'), MACHO)
  arquivo(join(c, 'Resources', 'inicio', 'broto-pet.js'), 'console.log(1)')
  arquivo(join(c, 'Resources', 'app.asar'), 'asar')
  return app
}

test('finds each piece with code once, without following links or picking up the main executable separately', () => {
  const app = appFalso()
  const nomes = pecasDoApp(app).map((p) => `${p.tipo} ${relative(app, p.caminho) || '.'}`)
  expect(nomes.sort()).toEqual(
    [
      'pacote .',
      'pacote Contents/Frameworks/Electron Framework.framework',
      'biblioteca Contents/Frameworks/Electron Framework.framework/Versions/A/Libraries/libffmpeg.dylib',
      'executavel Contents/Frameworks/Electron Framework.framework/Versions/A/Helpers/chrome_crashpad_handler',
      'pacote Contents/Frameworks/broto.chat Helper.app',
      `executavel Contents/Resources/${AJUDANTE_NOTCH}`,
      'executavel Contents/Resources/servidor/broto-servidor',
    ].sort(),
  )
})

test('signs inside out: nothing comes after what contains it, and the app comes last', () => {
  const app = appFalso()
  const ordem = pecasDoApp(app).map((p) => p.caminho)
  expect(ordem.at(-1)).toBe(app)
  for (const [i, p] of ordem.entries())
    for (const depois of ordem.slice(i + 1)) expect(depois.startsWith(`${p}/`)).toBe(false)
  const fw = ordem.findIndex((p) => p.endsWith('Electron Framework.framework'))
  expect(ordem.findIndex((p) => p.endsWith('libffmpeg.dylib'))).toBeLessThan(fw)
  expect(ordem.findIndex((p) => p.endsWith(AJUDANTE_NOTCH))).toBeLessThan(ordem.length - 1)
})

test('the order is stable and does not repeat the app', () => {
  const app = '/x/a.app'
  const pecas = [
    { caminho: '/x/a.app', tipo: 'pacote' as const },
    { caminho: '/x/a.app/Contents/Resources/b', tipo: 'executavel' as const },
    { caminho: '/x/a.app/Contents/Resources/a', tipo: 'executavel' as const },
  ]
  expect(ordemDeAssinatura(app, pecas).map((p) => p.caminho)).toEqual([
    '/x/a.app/Contents/Resources/a',
    '/x/a.app/Contents/Resources/b',
    '/x/a.app',
  ])
})

test('the notch helper, libraries and frameworks do not get the app entitlements', () => {
  expect(
    levaEntitlements({ caminho: `/a.app/Contents/Resources/${AJUDANTE_NOTCH}`, tipo: 'executavel' }),
  ).toBe(false)
  expect(levaEntitlements({ caminho: '/a.app/x/libffmpeg.dylib', tipo: 'biblioteca' })).toBe(false)
  expect(levaEntitlements({ caminho: '/a.app/Contents/Frameworks/E.framework', tipo: 'pacote' })).toBe(false)
  expect(levaEntitlements({ caminho: '/a.app', tipo: 'pacote' })).toBe(true)
  expect(levaEntitlements({ caminho: '/a.app/Contents/Frameworks/H.app', tipo: 'pacote' })).toBe(true)
  expect(
    levaEntitlements({ caminho: '/a.app/Contents/Resources/servidor/broto-servidor', tipo: 'executavel' }),
  ).toBe(true)
})

test('Developer ID uses entitlements without disabling library validation; ad-hoc keeps it disabled', () => {
  const recursos = join(import.meta.dir, '..', 'recursos')
  const adhoc = readFileSync(entitlementsPara(recursos, '-'), 'utf8')
  const devid = readFileSync(entitlementsPara(recursos, 'Developer ID Application: X (ABCDE12345)'), 'utf8')
  expect(adhoc).toContain('com.apple.security.cs.disable-library-validation')
  expect(devid).not.toContain('com.apple.security.cs.disable-library-validation')
  for (const chave of ['allow-jit', 'allow-unsigned-executable-memory', 'audio-input', 'apple-events'])
    expect(devid).toContain(chave)
})
