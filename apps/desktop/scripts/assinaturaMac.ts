import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs'
import { basename, dirname, join, relative, sep } from 'node:path'
import { $ } from 'bun'

export type TipoPeca = 'pacote' | 'biblioteca' | 'executavel'
export interface Peca {
  caminho: string
  tipo: TipoPeca
}

export const AJUDANTE_NOTCH = 'broto-notch'
export const AJUDANTE_SOM = 'broto-som'

const PACOTES = ['.app', '.framework', '.appex', '.xpc', '.bundle']
const MAGICOS_MACH_O_E_UNIVERSAL = new Set([
  0xfeedface, 0xfeedfacf, 0xcefaedfe, 0xcffaedfe, 0xcafebabe, 0xbebafeca,
])

const ehPacote = (nome: string) => PACOTES.some((ext) => nome.endsWith(ext))

function ehMachO(arquivo: string): boolean {
  const fd = openSync(arquivo, 'r')
  try {
    const b = Buffer.alloc(4)
    if (readSync(fd, b, 0, 4, 0) < 4) return false
    return MAGICOS_MACH_O_E_UNIVERSAL.has(b.readUInt32BE(0))
  } finally {
    closeSync(fd)
  }
}

function ehPrincipalDoPacote(arquivo: string): boolean {
  const pasta = dirname(arquivo)
  if (basename(pasta) === 'MacOS' && basename(dirname(pasta)) === 'Contents') return true
  const versoes = dirname(pasta)
  if (basename(versoes) !== 'Versions') return false
  return basename(dirname(versoes)) === `${basename(arquivo)}.framework`
}

export function pecasDoApp(app: string): Peca[] {
  const pecas: Peca[] = []
  const anda = (pasta: string) => {
    for (const nome of readdirSync(pasta)) {
      const caminho = join(pasta, nome)
      const info = lstatSync(caminho)
      if (info.isSymbolicLink()) continue
      if (info.isDirectory()) {
        anda(caminho)
        if (ehPacote(nome)) pecas.push({ caminho, tipo: 'pacote' })
      } else if (info.isFile() && ehMachO(caminho) && !ehPrincipalDoPacote(caminho)) {
        pecas.push({
          caminho,
          tipo: nome.endsWith('.dylib') || nome.endsWith('.so') ? 'biblioteca' : 'executavel',
        })
      }
    }
  }
  anda(join(app, 'Contents'))
  return ordemDeAssinatura(app, pecas)
}

export function ordemDeAssinatura(app: string, pecas: Peca[]): Peca[] {
  const fundura = (p: Peca) => relative(app, p.caminho).split(sep).length
  const ordenadas = pecas
    .filter((p) => p.caminho !== app)
    .sort((a, b) => fundura(b) - fundura(a) || a.caminho.localeCompare(b.caminho))
  return [...ordenadas, { caminho: app, tipo: 'pacote' }]
}

export function levaEntitlements(p: Peca): boolean {
  if (p.tipo === 'biblioteca') return false
  if (p.tipo === 'pacote' && p.caminho.endsWith('.framework')) return false
  return basename(p.caminho) !== AJUDANTE_NOTCH
}

export function entitlementsPara(recursos: string, identidade: string): string {
  return join(recursos, identidade === '-' ? 'entitlements.mac.plist' : 'entitlements.mac.devid.plist')
}

export interface OpcoesAssinatura {
  identidade: string
  entitlements: string
}

export async function assinaApp(app: string, { identidade, entitlements }: OpcoesAssinatura) {
  const adhoc = identidade === '-'
  const pecas = pecasDoApp(app)
  for (const p of pecas) {
    const extras = [
      ...(levaEntitlements(p) ? ['--entitlements', entitlements] : []),
      ...(adhoc ? [] : ['--timestamp']),
    ]
    await $`codesign --force --options runtime --sign ${identidade} ${extras} ${p.caminho}`.quiet()
  }
  console.log(`  ${pecas.length} peças assinadas, de dentro para fora`)
  await $`codesign --verify --deep --strict --verbose=2 ${app}`
  if (!adhoc) await $`spctl --assess --type execute --verbose ${app}`
}
