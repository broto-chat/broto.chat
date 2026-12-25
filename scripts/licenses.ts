import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export const ALLOWED_LICENSES = new Set([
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

export const RELEASED: Record<string, string> = {}

export function accept(expression: string): boolean {
  const e = expression.trim().replace(/^\((.*)\)$/, '$1')
  if (!e) return false
  if (/\sOR\s/i.test(e)) return e.split(/\s+OR\s+/i).some(accept)
  if (/\sAND\s/i.test(e)) return e.split(/\s+AND\s+/i).every(accept)
  return ALLOWED_LICENSES.has(e.replace(/\s+WITH\s+.*/i, '').replace(/\+$/, '-or-later'))
}

export function licenseOf(bundle: { license?: unknown; licenses?: unknown }): string {
  const l = bundle.license ?? bundle.licenses
  if (typeof l === 'string') return l
  if (Array.isArray(l))
    return l
      .map((x) => (typeof x === 'string' ? x : ((x as { type?: string })?.type ?? '')))
      .filter(Boolean)
      .join(' OR ')
  if (l && typeof l === 'object' && 'type' in l) return String((l as { type: unknown }).type)
  return ''
}

export type Package = { nome: string; versao: string; licenca: string }

export function installed(root = 'node_modules/.bun'): Package[] {
  const list: Package[] = []
  for (const folder of readdirSync(root)) {
    if (folder.startsWith('.') || folder === 'node_modules') continue
    const name = folder.startsWith('@')
      ? `@${folder.slice(1).split('@')[0]?.replace('+', '/')}`
      : (folder.split('@')[0] as string)
    const file = join(root, folder, 'node_modules', name, 'package.json')
    if (!existsSync(file)) continue
    const j = JSON.parse(readFileSync(file, 'utf8'))
    list.push({ nome: j.name ?? name, versao: j.version ?? '', licenca: licenseOf(j) })
  }
  return list
}

export const rejected = (list: Package[]) => list.filter((p) => !(p.nome in RELEASED) && !accept(p.licenca))

if (import.meta.main) {
  if (!existsSync('node_modules/.bun')) {
    console.error('No node_modules/.bun: run bun install first.')
    process.exit(1)
  }
  const list = installed()
  const outside = rejected(list)
  for (const p of outside)
    console.error(`${p.nome}@${p.versao}: license "${p.licenca || 'none'}" not on the list`)
  if (outside.length) {
    console.error(
      '\nLicense not compatible with AGPL-3.0 (or not declared). Swap the dependency or justify it in the issue.',
    )
    process.exit(1)
  }
  console.log(`Licenses ok in ${list.length} packages.`)
}
