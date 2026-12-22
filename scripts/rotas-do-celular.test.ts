import { expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const app = join(import.meta.dir, '..', 'apps', 'mobile', 'src', 'app')

const rotas = (pasta: string): string[] =>
  readdirSync(pasta, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? rotas(join(pasta, e.name)) : /\.tsx?$/.test(e.name) ? [join(pasta, e.name)] : [],
  )

function donaDaRota(caminho: string) {
  const primeiro = caminho.split('/')[0]?.replace(/\.tsx?$/, '') ?? ''
  if (primeiro === '_layout') return 'casca/'
  return `funcoes/${primeiro === 'index' ? 'inicio' : primeiro}/`
}

const importsDe = (texto: string) => [...texto.matchAll(/from\s+'([^']+)'/g)].map((m) => m[1] as string)

test('the route owner comes from the first part of the path', () => {
  expect(donaDaRota('caixa.tsx')).toBe('funcoes/caixa/')
  expect(donaDaRota('conversa/[id].tsx')).toBe('funcoes/conversa/')
  expect(donaDaRota('index.tsx')).toBe('funcoes/inicio/')
  expect(donaDaRota('_layout.tsx')).toBe('casca/')
})

test('each phone route only re-exports the screen of its function, and _layout, the shell root', () => {
  const fora = rotas(app).flatMap((arquivo) => {
    const caminho = relative(app, arquivo)
    const dona = `@/${donaDaRota(caminho)}`
    const texto = readFileSync(arquivo, 'utf8')
    const imports = importsDe(texto)
    const certo = imports.length === 1 && imports.every((i) => i.startsWith(dona))
    return certo && texto.trim().split('\n').length === 1 ? [] : [caminho]
  })
  expect(fora).toEqual([])
})
