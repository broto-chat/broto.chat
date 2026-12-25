import { expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, normalize, relative } from 'node:path'

const SRC = join(import.meta.dir, '..', 'apps', 'web', 'src')
const IMPORT = /\bfrom\s*'(\.[^']+)'|\bimport\s*\(\s*'(\.[^']+)'/g

const arquivos = (pasta: string): string[] =>
  readdirSync(pasta, { withFileTypes: true }).flatMap((d) =>
    d.isDirectory()
      ? arquivos(join(pasta, d.name))
      : /\.tsx?$/.test(d.name) && !/\.test\.tsx?$/.test(d.name)
        ? [join(pasta, d.name)]
        : [],
  )

export function donoDe(caminho: string) {
  const [topo, funcao] = caminho.split('/')
  if (topo === 'functions' && funcao && !/\.tsx?$/.test(funcao)) return `functions/${funcao}`
  return topo === 'common' ? caminho.replace(/\.tsx?$/, '') : (topo as string)
}

test('each file in common/ serves at least two owners (functions or the shell), directly or through another in common/', () => {
  const quem = new Map<string, Set<string>>()
  for (const f of arquivos(SRC)) {
    const de = relative(SRC, f)
    for (const m of readFileSync(f, 'utf8').matchAll(IMPORT)) {
      const alvo = normalize(join(dirname(de), (m[1] ?? m[2]) as string)).replace(/\.tsx?$/, '')
      const dono = donoDe(de)
      if (alvo.startsWith('common/') && dono !== alvo) quem.set(alvo, (quem.get(alvo) ?? new Set()).add(dono))
    }
  }
  const donos = (c: string, visto = new Set<string>()): Set<string> => {
    if (visto.has(c)) return new Set()
    visto.add(c)
    return new Set(
      [...(quem.get(c) ?? [])].flatMap((d) => (d.startsWith('common/') ? [...donos(d, visto)] : [d])),
    )
  }
  const comum = arquivos(join(SRC, 'common')).map((f) => relative(SRC, f).replace(/\.tsx?$/, ''))
  const sozinhos = comum.map((c) => ({ c, donos: [...donos(c)].sort() })).filter((x) => x.donos.length < 2)
  expect(sozinhos).toEqual([])
})
