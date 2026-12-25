import { expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const app = join(import.meta.dir, '..', 'apps', 'mobile', 'src', 'app')

const rotas = (pasta: string): string[] =>
  readdirSync(pasta, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? rotas(join(pasta, e.name)) : /\.tsx?$/.test(e.name) ? [join(pasta, e.name)] : [],
  )

const PASTA_DA_ROTA: Record<string, string> = {
  agente: 'agent',
  agentes: 'agents',
  ajustes: 'settings',
  caixa: 'inbox',
  conversa: 'conversation',
  entrar: 'signIn',
  index: 'start',
  menu: 'menu',
  tarefa: 'task',
  tarefas: 'tasks',
  tela: 'screen',
}

function donaDaRota(caminho: string) {
  const primeiro = caminho.split('/')[0]?.replace(/\.tsx?$/, '') ?? ''
  if (primeiro === '_layout') return 'shell/'
  return `functions/${PASTA_DA_ROTA[primeiro] ?? primeiro}/`
}

const importsDe = (texto: string) => [...texto.matchAll(/from\s+'([^']+)'/g)].map((m) => m[1] as string)

test('the route owner comes from the first part of the path', () => {
  expect(donaDaRota('caixa.tsx')).toBe('functions/inbox/')
  expect(donaDaRota('conversa/[id].tsx')).toBe('functions/conversation/')
  expect(donaDaRota('index.tsx')).toBe('functions/start/')
  expect(donaDaRota('_layout.tsx')).toBe('shell/')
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
