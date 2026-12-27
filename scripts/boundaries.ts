import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, normalize } from 'node:path'
import {
  type ContractChange,
  compareRatchet,
  firstExisting,
  type Ratchet,
} from '../packages/types/src/contract'
import { LEGACY_BOUNDARIES_FILE } from '../packages/types/src/contractLegacy'

export const ALLOWED: Record<string, string[]> = {
  'packages/types': [],
  'packages/tokens': [],
  'packages/config': ['packages/types'],
  'packages/db': ['packages/types', 'packages/config'],
  'packages/engine': ['packages/types', 'packages/config', 'packages/db'],
  'apps/server': ['packages/types', 'packages/config', 'packages/db', 'packages/engine', 'packages/tokens'],
  'apps/web': ['packages/types', 'packages/tokens', 'packages/mascot'],
  'apps/mobile': ['packages/types', 'packages/tokens', 'packages/mascot'],
  'packages/mascot': ['packages/types'],
  'apps/desktop': ['packages/types', 'packages/config'],
  'apps/machine': ['packages/types', 'packages/config'],
  'apps/broto': ['apps/machine', 'packages/types', 'packages/config'],
}

export const ONLY_IMPORT: { arquivos: RegExp; pode: string[]; quem: string }[] = [
  {
    arquivos: /^apps\/desktop\/src\/preload\/[^/]+\.ts$/,
    pode: ['electron', '@broto/types'],
    quem: 'desktop app preload',
  },
]

const restrictionOf = (file: string) =>
  file.endsWith('.test.ts') ? undefined : ONLY_IMPORT.find((r) => r.arquivos.test(file))

const canImport = (can: string[], especificador: string) =>
  can.some((p) => especificador === p || especificador.startsWith(`${p}/`))

export interface Exception {
  de: string
  para: string
  motivo: string
  ate: string
}

export const EXCEPTIONS: Exception[] = [
  {
    de: 'apps/server/src/machines.test.ts',
    para: 'apps/machine/src/',
    motivo: 'end-to-end server test with the real machine client',
    ate: '2027-06-30',
  },
]

const dataIso = (s: string) => {
  const t = Date.parse(`${s}T00:00:00Z`)
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(t) && new Date(t).toISOString().startsWith(s)
}

export function expiredExceptions(exceptions: Exception[], today: string): string[] {
  return exceptions.flatMap((e) => {
    const which = `${e.de} imports ${e.para} (${e.motivo})`
    if (!dataIso(e.ate)) return [`Exception without a valid ISO date (YYYY-MM-DD): ${which}, ate "${e.ate}".`]
    if (e.ate < today)
      return [
        `Exception expired on ${e.ate}: ${which}. Resolve the import or, with a reason in the issue, renew the date in EXCEPTIONS.`,
      ]
    return []
  })
}

const matchFolderOrFile = (alvo: string, para: string) =>
  para.endsWith('/') ? alvo.startsWith(para) : alvo === para

const NAMES: Record<string, string> = {
  '@broto/types': 'packages/types',
  '@broto/tokens': 'packages/tokens',
  '@broto/config': 'packages/config',
  '@broto/db': 'packages/db',
  '@broto/engine': 'packages/engine',
  '@broto/server': 'apps/server',
  '@broto/web': 'apps/web',
  '@broto/mobile': 'apps/mobile',
  '@broto/mascot': 'packages/mascot',
  '@broto/desktop': 'apps/desktop',
  '@broto/machine': 'apps/machine',
  '@broto/cli': 'apps/broto',
}

export type Violation = { arquivo: string; linha: number; importa: string; destino: string }

export const workspaceOf = (file: string): string | undefined => {
  const m = /^(apps|packages)\/[^/]+/.exec(file)
  return m ? m[0] : undefined
}

const IMPORT_LINE =
  /^\s*(?:import|export|\})[^'"]*?\bfrom\s*['"]([^'"]+)['"]|^\s*import\s*['"]([^'"]+)['"]|\b(?:import|require)\s*\(\s*['"]([^'"]+)['"]/

export function destinationOf(file: string, especificador: string): string | undefined {
  if (especificador.startsWith('@broto/')) {
    const name = especificador.split('/').slice(0, 2).join('/')
    return NAMES[name] ?? name
  }
  if (!especificador.startsWith('.')) return undefined
  return normalize(join(dirname(file), especificador))
}

export function verify(file: string, text: string): Violation[] {
  const origin = workspaceOf(file)
  if (!origin) return []
  const allowed = ALLOWED[origin]
  const restriction = restrictionOf(file)
  const violations: Violation[] = []
  text.split('\n').forEach((line, i) => {
    const m = IMPORT_LINE.exec(line)
    const especificador = m?.[1] ?? m?.[2] ?? m?.[3]
    if (!especificador) return
    if (restriction) {
      if (!canImport(restriction.pode, especificador))
        violations.push({
          arquivo: file,
          linha: i + 1,
          importa: especificador,
          destino: `${restriction.quem} only imports ${restriction.pode.join(' and ')}`,
        })
      return
    }
    const path = destinationOf(file, especificador)
    if (!path) return
    const readPackageJson = path.endsWith('package.json')
    if (readPackageJson) return
    const destination = workspaceOf(path) ?? (especificador.startsWith('@broto/') ? path : undefined)
    if (!destination || destination === origin) return
    if (allowed?.includes(destination)) return
    const target = path.replace(/\.tsx?$/, '')
    if (EXCEPTIONS.some((e) => file.startsWith(e.de) && matchFolderOrFile(target, e.para))) return
    violations.push({ arquivo: file, linha: i + 1, importa: especificador, destino: destination })
  })
  return violations
}

export interface FolderRule {
  id: string
  de: string
  naoImporta: string[]
  mensagem: string
}

export const FOLDER_RULES: FolderRule[] = [
  {
    id: 'function-does-not-import-function',
    de: 'apps/web/src/functions/*/',
    naoImporta: ['apps/web/src/functions/*/', 'apps/web/src/shell/'],
    mensagem:
      'A function does not import another one or the shell. What both use goes to client/ (data), primitives/ (screen piece), hooks/ or common/ (piece with data that more than one function uses).',
  },
  {
    id: 'primitive-does-not-import-client-or-function',
    de: 'apps/web/src/primitives/',
    naoImporta: [
      'apps/web/src/client/',
      'apps/web/src/functions/',
      'apps/web/src/common/',
      'apps/web/src/shell/',
    ],
    mensagem:
      'A primitive is a screen piece without app data: it receives everything by props. The function that uses it fetches the data.',
  },
  {
    id: 'client-does-not-import-screen',
    de: 'apps/web/src/client/',
    naoImporta: [
      'apps/web/src/functions/',
      'apps/web/src/primitives/',
      'apps/web/src/hooks/',
      'apps/web/src/common/',
      'apps/web/src/shell/',
    ],
    mensagem:
      'The client (api, store, route, events) knows neither screens nor React. The screen reads the client.',
  },
  {
    id: 'hook-does-not-import-screen',
    de: 'apps/web/src/hooks/',
    naoImporta: [
      'apps/web/src/functions/',
      'apps/web/src/primitives/',
      'apps/web/src/common/',
      'apps/web/src/shell/',
    ],
    mensagem: 'A hook serves any screen and knows none. What belongs to one function stays in its folder.',
  },
  {
    id: 'common-does-not-import-function',
    de: 'apps/web/src/common/',
    naoImporta: ['apps/web/src/functions/', 'apps/web/src/shell/'],
    mensagem:
      'common/ is what more than one function uses and it knows none. What belongs to a single function stays in its folder; what it needs from the screen arrives by props.',
  },
  {
    id: 'shell-does-not-import-function',
    de: 'apps/web/src/shell/',
    naoImporta: ['apps/web/src/functions/*/'],
    mensagem:
      'The shell finds the functions through the generated list (functions/index.ts, bun run funcoes). What a function puts in the shell goes in its route.tsx (bands, background, useNaCasca); what the shell and a function use goes to common/.',
  },
  {
    id: 'function-does-not-import-function-on-mobile',
    de: 'apps/mobile/src/functions/*/',
    naoImporta: ['apps/mobile/src/functions/*/', 'apps/mobile/src/shell/', 'apps/mobile/src/app/'],
    mensagem:
      'On mobile, a function does not import another one, nor the shell, nor the app/ routes. What both use goes to client/, primitives/, hooks/ or common/.',
  },
  {
    id: 'primitive-does-not-import-client-or-function-on-mobile',
    de: 'apps/mobile/src/primitives/',
    naoImporta: [
      'apps/mobile/src/client/',
      'apps/mobile/src/functions/',
      'apps/mobile/src/common/',
      'apps/mobile/src/shell/',
      'apps/mobile/src/app/',
    ],
    mensagem:
      'On mobile, a primitive is a screen piece without app data: it receives everything by props or by a context that the shell fills.',
  },
  {
    id: 'client-does-not-import-screen-on-mobile',
    de: 'apps/mobile/src/client/',
    naoImporta: [
      'apps/mobile/src/functions/',
      'apps/mobile/src/primitives/',
      'apps/mobile/src/hooks/',
      'apps/mobile/src/common/',
      'apps/mobile/src/shell/',
      'apps/mobile/src/app/',
    ],
    mensagem:
      'On mobile, the client (api, state, session, notices) does not know screens. The screen reads the client; what the client tells the screen goes through a wiring function, like enableReactions.',
  },
  {
    id: 'hook-does-not-import-screen-on-mobile',
    de: 'apps/mobile/src/hooks/',
    naoImporta: [
      'apps/mobile/src/functions/',
      'apps/mobile/src/primitives/',
      'apps/mobile/src/common/',
      'apps/mobile/src/shell/',
      'apps/mobile/src/app/',
    ],
    mensagem:
      'On mobile, a hook serves any screen and knows none. What comes from a piece (the mascot reactor, the hat search) arrives by parameter.',
  },
  {
    id: 'common-does-not-import-function-on-mobile',
    de: 'apps/mobile/src/common/',
    naoImporta: ['apps/mobile/src/functions/', 'apps/mobile/src/shell/', 'apps/mobile/src/app/'],
    mensagem:
      'On mobile, common/ is the piece with data that more than one function uses and it knows none. What belongs to a single function stays in its folder.',
  },
  {
    id: 'shell-does-not-import-function-on-mobile',
    de: 'apps/mobile/src/shell/',
    naoImporta: ['apps/mobile/src/functions/*/', 'apps/mobile/src/app/'],
    mensagem:
      'On mobile, expo-router finds the screens through the files in app/; the shell does not import functions. What the shell and a function use goes to common/.',
  },
  {
    id: 'route-only-imports-function-and-shell',
    de: 'apps/mobile/src/app/',
    naoImporta: [
      'apps/mobile/src/client/',
      'apps/mobile/src/primitives/',
      'apps/mobile/src/common/',
      'apps/mobile/src/hooks/',
    ],
    mensagem:
      'A route in app/ is thin: it only re-exports the screen of its function (functions/<function>/) or the shell root. The screen, the data and the hooks live in the function.',
  },
  {
    id: 'main-does-not-import-preload',
    de: 'apps/desktop/src/main/',
    naoImporta: ['apps/desktop/src/preload/'],
    mensagem: 'The main process and the preload only talk over IPC and only share types, from @broto/types.',
  },
  {
    id: 'domain-does-not-import-index',
    de: 'packages/types/src/',
    naoImporta: ['packages/types/src/index'],
    mensagem:
      'A types domain file imports the file of the other domain, never index.ts, which only re-exports. Is the type missing from its own file? Take it out of index.ts.',
  },
]

const FOLDER_RATCHET_FILE = 'broto.boundaries.json'

export const IMPORT_SHORTCUTS: Record<string, string> = { 'apps/mobile/': 'apps/mobile/src/' }

export function importPath(file: string, especificador: string): string | undefined {
  if (especificador.startsWith('.')) return normalize(join(dirname(file), especificador))
  if (!especificador.startsWith('@/')) return undefined
  const app = Object.keys(IMPORT_SHORTCUTS).find((a) => file.startsWith(a))
  return app ? normalize(`${IMPORT_SHORTCUTS[app]}${especificador.slice(2)}`) : undefined
}

const folderDefault = (p: string) =>
  new RegExp(`^${p.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]+')}`)

const startOf = (defaultValue: string, path: string) => folderDefault(defaultValue).exec(path)?.[0]

function breakFromFolder(r: FolderRule, origin: string, target: string, isFile: boolean): boolean {
  return r.naoImporta.some((p) => {
    if (!p.endsWith('/')) return target === p || `${target}/index` === p
    const destination = startOf(p, isFile ? target : `${target}/`)
    return destination !== undefined && destination !== origin
  })
}

export type FolderViolation = { regra: string; arquivo: string; linha: number; importa: string }

export function verifyFolders(
  file: string,
  text: string,
  rules = FOLDER_RULES,
  modules?: Set<string>,
): FolderViolation[] {
  if (/\.test\.tsx?$/.test(file)) return []
  const aplicaveis = rules.flatMap((r) => {
    const origin = startOf(r.de, file)
    return origin ? [{ r, origem: origin }] : []
  })
  if (!aplicaveis.length) return []
  const violations: FolderViolation[] = []
  text.split('\n').forEach((line, i) => {
    const m = IMPORT_LINE.exec(line)
    const especificador = m?.[1] ?? m?.[2] ?? m?.[3]
    const path = especificador ? importPath(file, especificador) : undefined
    if (!path) return
    const target = path.replace(/\.(tsx?|m?js)$/, '')
    const isFile = modules?.has(target) ?? false
    for (const { r, origem } of aplicaveis)
      if (breakFromFolder(r, origem, target, isFile))
        violations.push({ regra: r.id, arquivo: file, linha: i + 1, importa: especificador })
  })
  return violations
}

export function folderAccount(rules: FolderRule[], violations: FolderViolation[]): Ratchet {
  const c: Ratchet = Object.fromEntries(rules.map((r) => [r.id, {}]))
  for (const v of violations) {
    const byFile = c[v.regra] ?? {}
    byFile[v.arquivo] = (byFile[v.arquivo] ?? 0) + 1
    c[v.regra] = byFile
  }
  return c
}

export function lowerFolderRatchet(saved: Ratchet, current: Ratchet, rules: FolderRule[]): Ratchet {
  return Object.fromEntries(
    rules.map(({ id }) => {
      const g = saved[id] ?? {}
      const a = current[id] ?? {}
      const stays = Object.keys(g)
        .sort()
        .flatMap((file) => {
          const n = Math.min(g[file] ?? 0, a[file] ?? 0)
          return n > 0 ? [[file, n] as const] : []
        })
      return [id, Object.fromEntries(stays)]
    }),
  )
}

const sorted = (c: Ratchet): Ratchet =>
  Object.fromEntries(
    Object.keys(c)
      .sort()
      .map((id) => [
        id,
        Object.fromEntries(Object.entries(c[id] ?? {}).sort(([x], [y]) => x.localeCompare(y))),
      ]),
  )

const explain = (m: ContractChange) => `${m.arquivo}: ${m.antes} in the ratchet, ${m.agora} now (${m.regra})`

if (import.meta.main) {
  const args = process.argv.slice(2)
  const list = Bun.spawnSync(['git', 'ls-files', '-z', 'apps', 'packages'])
    .stdout.toString()
    .split('\0')
    .filter((f) => /\.(ts|tsx|mts|js|mjs)$/.test(f) && existsSync(f))
  const modules = new Set(list.map((f) => f.replace(/\.(tsx?|mts|m?js)$/, '')))
  const desconhecidos = new Set<string>()
  const violations: Violation[] = []
  const inFolder: FolderViolation[] = []
  for (const f of list) {
    const ws = workspaceOf(f)
    if (ws && !(ws in ALLOWED)) desconhecidos.add(ws)
    const text = readFileSync(f, 'utf8')
    violations.push(...verify(f, text))
    inFolder.push(...verifyFolders(f, text, FOLDER_RULES, modules))
  }
  const base = join(import.meta.dir, '..')
  const ratchetPath = join(
    base,
    firstExisting([FOLDER_RATCHET_FILE, LEGACY_BOUNDARIES_FILE], (c) => existsSync(join(base, c))),
  )
  const saved: Ratchet = existsSync(ratchetPath) ? JSON.parse(readFileSync(ratchetPath, 'utf8')) : {}
  const current = folderAccount(FOLDER_RULES, inFolder)
  const adotar = args.includes('--adotar') ? args[args.indexOf('--adotar') + 1] : undefined
  if (adotar !== undefined) {
    if (!FOLDER_RULES.some((r) => r.id === adotar)) {
      console.error(`There is no folder rule "${adotar}" in scripts/boundaries.ts.`)
      process.exit(2)
    }
    const fresh = lowerFolderRatchet({ ...saved, [adotar]: current[adotar] ?? {} }, current, FOLDER_RULES)
    writeFileSync(ratchetPath, `${JSON.stringify(sorted(fresh), null, 2)}\n`)
    console.log(
      `Folder rule ${adotar} adopted with ${Object.keys(fresh[adotar] ?? {}).length} file(s) in the ratchet.`,
    )
    process.exit(0)
  }
  let comp = compareRatchet(saved, current)
  if (args.includes('--descer') && !comp.piorou.length) {
    const fresh = lowerFolderRatchet(saved, current, FOLDER_RULES)
    writeFileSync(ratchetPath, `${JSON.stringify(sorted(fresh), null, 2)}\n`)
    comp = compareRatchet(fresh, current)
  }
  const expired = expiredExceptions(EXCEPTIONS, new Date().toISOString().slice(0, 10))
  for (const ws of desconhecidos) console.error(`${ws}: new package outside the boundaries table`)
  for (const v of expired) console.error(v)
  for (const v of violations) console.error(`${v.arquivo}:${v.linha} imports ${v.importa} (${v.destino})`)
  for (const r of FOLDER_RULES) {
    const worses = comp.piorou.filter((m) => m.regra === r.id)
    if (!worses.length) continue
    for (const m of worses) {
      for (const v of inFolder.filter((x) => x.regra === r.id && x.arquivo === m.arquivo))
        console.error(`${v.arquivo}:${v.linha} imports ${v.importa} (${r.id})`)
      console.error(`  ${explain(m)}`)
    }
    console.error(`  ${r.mensagem}`)
  }
  if (comp.melhorou.length)
    console.error(
      `The folder ratchet is above the code:\n${comp.melhorou.map((m) => `  ${explain(m)}`).join('\n')}\nRun "bun scripts/boundaries.ts --descer" and include ${FOLDER_RATCHET_FILE}.`,
    )
  if (
    violations.length ||
    desconhecidos.size ||
    expired.length ||
    comp.piorou.length ||
    comp.melhorou.length
  ) {
    console.error(
      '\nOutside the boundaries rule (AGENTS.md). Fix the import or the table in scripts/boundaries.ts.',
    )
    process.exit(1)
  }
  console.log(
    `Boundaries ok in ${list.length} files, ${inFolder.length} old folder import(s) in the ratchet.`,
  )
}
