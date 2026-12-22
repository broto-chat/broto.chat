import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export const PERMITIDAS = new Set([
  'MIT',
  'MIT-0',
  'ISC',
  '0BSD',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'Apache-2.0',
  'BlueOak-1.0.0',
  'Unlicense',
  'CC0-1.0',
  'CC-BY-4.0',
  'Python-2.0',
  'Zlib',
  'MPL-2.0',
  'LGPL-2.1-or-later',
  'LGPL-3.0',
  'LGPL-3.0-only',
  'LGPL-3.0-or-later',
  'GPL-3.0',
  'GPL-3.0-only',
  'GPL-3.0-or-later',
  'AGPL-3.0',
  'AGPL-3.0-only',
  'AGPL-3.0-or-later',
])

export const LIBERADOS: Record<string, string> = {}

export function aceita(expressao: string): boolean {
  const e = expressao.trim().replace(/^\((.*)\)$/, '$1')
  if (!e) return false
  if (/\sOR\s/i.test(e)) return e.split(/\s+OR\s+/i).some(aceita)
  if (/\sAND\s/i.test(e)) return e.split(/\s+AND\s+/i).every(aceita)
  return PERMITIDAS.has(e.replace(/\s+WITH\s+.*/i, '').replace(/\+$/, '-or-later'))
}

export function licencaDe(pacote: { license?: unknown; licenses?: unknown }): string {
  const l = pacote.license ?? pacote.licenses
  if (typeof l === 'string') return l
  if (Array.isArray(l))
    return l
      .map((x) => (typeof x === 'string' ? x : ((x as { type?: string })?.type ?? '')))
      .filter(Boolean)
      .join(' OR ')
  if (l && typeof l === 'object' && 'type' in l) return String((l as { type: unknown }).type)
  return ''
}

export type Pacote = { nome: string; versao: string; licenca: string }

export function instalados(raiz = 'node_modules/.bun'): Pacote[] {
  const lista: Pacote[] = []
  for (const pasta of readdirSync(raiz)) {
    if (pasta.startsWith('.') || pasta === 'node_modules') continue
    const nome = pasta.startsWith('@')
      ? `@${pasta.slice(1).split('@')[0]?.replace('+', '/')}`
      : (pasta.split('@')[0] as string)
    const arquivo = join(raiz, pasta, 'node_modules', nome, 'package.json')
    if (!existsSync(arquivo)) continue
    const j = JSON.parse(readFileSync(arquivo, 'utf8'))
    lista.push({ nome: j.name ?? nome, versao: j.version ?? '', licenca: licencaDe(j) })
  }
  return lista
}

export const recusados = (lista: Pacote[]) =>
  lista.filter((p) => !(p.nome in LIBERADOS) && !aceita(p.licenca))

if (import.meta.main) {
  if (!existsSync('node_modules/.bun')) {
    console.error('No node_modules/.bun: run bun install first.')
    process.exit(1)
  }
  const lista = instalados()
  const fora = recusados(lista)
  for (const p of fora)
    console.error(`${p.nome}@${p.versao}: license "${p.licenca || 'none'}" not on the list`)
  if (fora.length) {
    console.error(
      '\nLicense not compatible with AGPL-3.0 (or not declared). Swap the dependency or justify it in the issue.',
    )
    process.exit(1)
  }
  console.log(`Licenses ok in ${lista.length} packages.`)
}
