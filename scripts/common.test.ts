import { expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, normalize, relative } from 'node:path'

const SRC = join(import.meta.dir, '..', 'apps', 'web', 'src')
const IMPORT = /\bfrom\s*'(\.[^']+)'|\bimport\s*\(\s*'(\.[^']+)'/g

const files = (folder: string): string[] =>
  readdirSync(folder, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory()
      ? files(join(folder, d.name))
      : /\.tsx?$/.test(d.name) && !/\.test\.tsx?$/.test(d.name)
        ? [join(folder, d.name)]
        : [],
  )

export function ownerOf(path: string) {
  const [top, fn] = path.split('/')
  if (top === 'functions' && fn && !/\.tsx?$/.test(fn)) return `functions/${fn}`
  return top === 'common' ? path.replace(/\.tsx?$/, '') : (top as string)
}

test('each file in common/ serves at least two owners (functions or the shell), directly or through another in common/', () => {
  const who = new Map<string, Set<string>>()
  for (const f of files(SRC)) {
    const from = relative(SRC, f)
    for (const m of readFileSync(f, 'utf8').matchAll(IMPORT)) {
      const target = normalize(join(dirname(from), (m[1] ?? m[2]) as string)).replace(/\.tsx?$/, '')
      const owner = ownerOf(from)
      if (target.startsWith('common/') && owner !== target)
        who.set(target, (who.get(target) ?? new Set()).add(owner))
    }
  }
  const owners = (c: string, seen = new Set<string>()): Set<string> => {
    if (seen.has(c)) return new Set()
    seen.add(c)
    return new Set(
      [...(who.get(c) ?? [])].flatMap((d) => (d.startsWith('common/') ? [...owners(d, seen)] : [d])),
    )
  }
  const common = files(join(SRC, 'common')).map((f) => relative(SRC, f).replace(/\.tsx?$/, ''))
  const standalone = common
    .map((c) => ({ c, donos: [...owners(c)].sort() }))
    .filter((x) => x.donos.length < 2)
  expect(standalone).toEqual([])
})
