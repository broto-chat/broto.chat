import { expect, test } from 'bun:test'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { validateMap } from '../packages/types/src/contract'
import { readContract } from './verify'

const ROOT = join(import.meta.dir, '..')
const read = (c: string) => readFileSync(join(ROOT, c), 'utf8')
const contract = readContract(ROOT)
const v = validateMap(JSON.parse(read(contract.map ?? '')))
const map = v.ok ? v.mapa : { versao: 1, funcoes: [] }
const routes = map.funcoes.map((f) => f.rota)

const matches = (defaultValue: string, path: string) => {
  const p = defaultValue.split('/').filter(Boolean)
  const c = path.split('/').filter(Boolean)
  return p.length === c.length && p.every((x, i) => x.startsWith(':') || x === c[i])
}

test('the function map is valid and the proofs only ask for functions in it', () => {
  expect(v.ok ? [] : v.erros).toEqual([])
  for (const id of contract.proofs?.functions ?? []) expect(map.funcoes.map((f) => f.id)).toContain(id)
})

test('every route in the map opens a function screen', () => {
  const folders = readdirSync(join(ROOT, 'apps/web/src/functions'), { withFileTypes: true }).filter((d) =>
    d.isDirectory(),
  )
  const patterns = folders.flatMap((d) => {
    const c = join(ROOT, 'apps/web/src/functions', d.name, 'route.tsx')
    return existsSync(c)
      ? [...readFileSync(c, 'utf8').matchAll(/padrao: '(\/[^']*)'/g)].map((m) => m[1] as string)
      : []
  })
  for (const r of routes) expect({ r, abre: patterns.some((p) => matches(p, r)) }).toEqual({ r, abre: true })
})

test('every settings section and every agent tab is in the map', () => {
  const settings = read('apps/web/src/functions/settings/Settings.tsx')
  const block = settings.slice(0, settings.indexOf('export type Tema'))
  for (const [, k] of block.matchAll(/\['([a-z]+)', '[^']+', '[a-z]+'\]/g))
    expect(routes).toContain(`/settings/${k}`)
  const agent = read('apps/web/src/functions/agent/Agent.tsx')
  const tabs = agent.slice(agent.indexOf('const ABAS'), agent.indexOf(']\n\n', agent.indexOf('const ABAS')))
  for (const [, k] of tabs.matchAll(/\['([a-z]+)', '[^']+'\]/g))
    expect(routes.some((r) => matches('/a/:id/:aba', r) && r.endsWith(`/${k}`))).toBe(true)
})
