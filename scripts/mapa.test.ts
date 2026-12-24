import { expect, test } from 'bun:test'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { validateMap } from '../packages/types/src/contract'
import { leContrato } from './verificar'

const RAIZ = join(import.meta.dir, '..')
const le = (c: string) => readFileSync(join(RAIZ, c), 'utf8')
const contrato = leContrato(RAIZ)
const v = validateMap(JSON.parse(le(contrato.mapa ?? '')))
const mapa = v.ok ? v.mapa : { versao: 1, funcoes: [] }
const rotas = mapa.funcoes.map((f) => f.rota)

const casa = (padrao: string, caminho: string) => {
  const p = padrao.split('/').filter(Boolean)
  const c = caminho.split('/').filter(Boolean)
  return p.length === c.length && p.every((x, i) => x.startsWith(':') || x === c[i])
}

test('the function map is valid and the proofs only ask for functions in it', () => {
  expect(v.ok ? [] : v.erros).toEqual([])
  for (const id of contrato.provas?.funcoes ?? []) expect(mapa.funcoes.map((f) => f.id)).toContain(id)
})

test('every route in the map opens a function screen', () => {
  const pastas = readdirSync(join(RAIZ, 'apps/web/src/funcoes'), { withFileTypes: true }).filter((d) =>
    d.isDirectory(),
  )
  const padroes = pastas.flatMap((d) => {
    const c = ['route.tsx', 'rota.tsx']
      .map((f) => join(RAIZ, 'apps/web/src/funcoes', d.name, f))
      .find((f) => existsSync(f))
    return c ? [...readFileSync(c, 'utf8').matchAll(/padrao: '(\/[^']*)'/g)].map((m) => m[1] as string) : []
  })
  for (const r of rotas) expect({ r, abre: padroes.some((p) => casa(p, r)) }).toEqual({ r, abre: true })
})

test('every settings section and every agent tab is in the map', () => {
  const ajustes = le('apps/web/src/funcoes/settings/Settings.tsx')
  const bloco = ajustes.slice(0, ajustes.indexOf('export type Tema'))
  for (const [, k] of bloco.matchAll(/\['([a-z]+)', '[^']+', '[a-z]+'\]/g))
    expect(rotas).toContain(`/ajustes/${k}`)
  const agente = le('apps/web/src/funcoes/agente/Agente.tsx')
  const abas = agente.slice(
    agente.indexOf('const ABAS'),
    agente.indexOf(']\n\n', agente.indexOf('const ABAS')),
  )
  for (const [, k] of abas.matchAll(/\['([a-z]+)', '[^']+'\]/g))
    expect(rotas.some((r) => casa('/a/:id/:aba', r) && r.endsWith(`/${k}`))).toBe(true)
})
