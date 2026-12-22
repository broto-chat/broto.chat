import { expect, test } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ENTRADAS_DO_APP } from './entradas'

const src = join(import.meta.dir, '..', 'src')

test('each app entry exists in src', () => {
  for (const [entrada] of ENTRADAS_DO_APP) expect(existsSync(join(src, `${entrada}.ts`))).toBe(true)
})

test('main loads each preload by the name the packaging generates', () => {
  const main = readFileSync(join(src, 'principal', 'inicio', 'main.ts'), 'utf8')
  for (const [entrada, saida] of ENTRADAS_DO_APP)
    if (entrada.startsWith('preload/')) expect(main).toContain(`'${saida}.cjs'`)
})

test('package.json points to the generated main', () => {
  const pkg = JSON.parse(readFileSync(join(import.meta.dir, '..', 'package.json'), 'utf8')) as {
    main: string
  }
  const main = ENTRADAS_DO_APP.find(([entrada]) => entrada.endsWith('/main'))
  expect(pkg.main).toBe(`dist/${main?.[1]}.cjs`)
})

test('every preload in src/preload is an app entry', () => {
  const preloads = new Bun.Glob('*.ts').scanSync(join(src, 'preload'))
  const entradas = ENTRADAS_DO_APP.map(([e]) => e)
  for (const f of preloads)
    if (!f.endsWith('.test.ts')) expect(entradas).toContain(`preload/${f.replace(/\.ts$/, '')}`)
})
