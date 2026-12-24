import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs'
import { basename, dirname, join, relative, sep } from 'node:path'
import { $ } from 'bun'

export type PieceType = 'pacote' | 'biblioteca' | 'executavel'
export interface Piece {
  caminho: string
  tipo: PieceType
}

export const NOTCH_HELPER = 'broto-notch'
export const SOUND_HELPER = 'broto-som'

const PACKAGES = ['.app', '.framework', '.appex', '.xpc', '.bundle']
const O_MACH_MAGICS_AND_UNIVERSAL = new Set([
  0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe, 0xcafebabe, 0xbebafeca,
])

const isPackage = (name: string) => PACKAGES.some((ext) => name.endsWith(ext))

function isMachO(file: string): boolean {
  const fd = openSync(file, 'r')
  try {
    const b = Buffer.alloc(4)
    if (readSync(fd, b, 0, 4, 0) < 4) return false
    return O_MACH_MAGICS_AND_UNIVERSAL.has(b.readUInt32BE(0))
  } finally {
    closeSync(fd)
  }
}

function isPackageMain(file: string): boolean {
  const folder = dirname(file)
  if (basename(folder) === 'MacOS' && basename(dirname(folder)) === 'Contents') return true
  const versions = dirname(folder)
  if (basename(versions) !== 'Versions') return false
  return basename(dirname(versions)) === `${basename(file)}.framework`
}

export function appPieces(app: string): Piece[] {
  const pieces: Piece[] = []
  const anda = (folder: string) => {
    for (const name of readdirSync(folder)) {
      const path = join(folder, name)
      const info = lstatSync(path)
      if (info.isSymbolicLink()) continue
      if (info.isDirectory()) {
        anda(path)
        if (isPackage(name)) pieces.push({ caminho: path, tipo: 'pacote' })
      } else if (info.isFile() && isMachO(path) && !isPackageMain(path)) {
        pieces.push({
          caminho: path,
          tipo: name.endsWith('.dylib') || name.endsWith('.so') ? 'biblioteca' : 'executavel',
        })
      }
    }
  }
  anda(join(app, 'Contents'))
  return signatureOrder(app, pieces)
}

export function signatureOrder(app: string, pieces: Piece[]): Piece[] {
  const fundura = (p: Piece) => relative(app, p.caminho).split(sep).length
  const sorted = pieces
    .filter((p) => p.caminho !== app)
    .sort((a, b) => fundura(b) - fundura(a) || a.caminho.localeCompare(b.caminho))
  return [...sorted, { caminho: app, tipo: 'pacote' }]
}

export function takesEntitlements(p: Piece): boolean {
  if (p.tipo === 'biblioteca') return false
  if (p.tipo === 'pacote' && p.caminho.endsWith('.framework')) return false
  return basename(p.caminho) !== NOTCH_HELPER
}

export function entitlementsFor(resources: string, identity: string): string {
  return join(resources, identity === '-' ? 'entitlements.mac.plist' : 'entitlements.mac.devid.plist')
}

export interface SignatureOptions {
  identidade: string
  entitlements: string
}

export async function signApp(app: string, { identidade, entitlements }: SignatureOptions) {
  const adhoc = identidade === '-'
  const pieces = appPieces(app)
  for (const p of pieces) {
    const extra = [
      ...(takesEntitlements(p) ? ['--entitlements', entitlements] : []),
      ...(adhoc ? [] : ['--timestamp']),
    ]
    await $`codesign --force --options runtime --sign ${identidade} ${extra} ${p.caminho}`.quiet()
  }
  console.log(`  ${pieces.length} pieces signed, inside out`)
  await $`codesign --verify --deep --strict --verbose=2 ${app}`
  if (!adhoc) await $`spctl --assess --type execute --verbose ${app}`
}
