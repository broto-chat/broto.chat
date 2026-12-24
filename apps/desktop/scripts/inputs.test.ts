import { expect, test } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { APP_INPUTS } from './inputs'

const src = join(import.meta.dir, '..', 'src')

test('each app entry exists in src', () => {
  for (const [input] of APP_INPUTS) expect(existsSync(join(src, `${input}.ts`))).toBe(true)
})

test('main loads each preload by the name the packaging generates', () => {
  const main = readFileSync(join(src, 'main', 'start', 'main.ts'), 'utf8')
  for (const [input, output] of APP_INPUTS)
    if (input.startsWith('preload/')) expect(main).toContain(`'${output}.cjs'`)
})

test('package.json points to the generated main', () => {
  const pkg = JSON.parse(readFileSync(join(import.meta.dir, '..', 'package.json'), 'utf8')) as {
    main: string
  }
  const main = APP_INPUTS.find(([input]) => input.endsWith('/main'))
  expect(pkg.main).toBe(`dist/${main?.[1]}.cjs`)
})

test('every preload in src/preload is an app entry', () => {
  const preloads = new Bun.Glob('*.ts').scanSync(join(src, 'preload'))
  const inputs = APP_INPUTS.map(([e]) => e)
  for (const f of preloads)
    if (!f.endsWith('.test.ts')) expect(inputs).toContain(`preload/${f.replace(/\.ts$/, '')}`)
})
