import { expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'

const app = join(import.meta.dir, '..', 'apps', 'mobile', 'src', 'app')

const routes = (folder: string): string[] =>
  readdirSync(folder, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? routes(join(folder, e.name)) : /\.tsx?$/.test(e.name) ? [join(folder, e.name)] : [],
  )

const ROUTE_FOLDER: Record<string, string> = {
  agent: 'agent',
  agents: 'agents',
  settings: 'settings',
  inbox: 'inbox',
  conversation: 'conversation',
  'sign-in': 'signIn',
  index: 'start',
  menu: 'menu',
  task: 'task',
  tasks: 'tasks',
  screen: 'screen',
}

function routeOwner(path: string) {
  const first = path.split('/')[0]?.replace(/\.tsx?$/, '') ?? ''
  if (first === '_layout') return 'shell/'
  if (first === '+native-intent') return 'client/'
  return `functions/${ROUTE_FOLDER[first] ?? first}/`
}

const importsOf = (text: string) => [...text.matchAll(/from\s+'([^']+)'/g)].map((m) => m[1] as string)

test('the route owner comes from the first part of the path', () => {
  expect(routeOwner('inbox.tsx')).toBe('functions/inbox/')
  expect(routeOwner('conversation/[id].tsx')).toBe('functions/conversation/')
  expect(routeOwner('index.tsx')).toBe('functions/start/')
  expect(routeOwner('_layout.tsx')).toBe('shell/')
})

test('each phone route only re-exports the screen of its function, and _layout, the shell root', () => {
  const outside = routes(app).flatMap((file) => {
    const path = relative(app, file)
    const owner = `@/${routeOwner(path)}`
    const text = readFileSync(file, 'utf8')
    const imports = importsOf(text)
    const certo = imports.length === 1 && imports.every((i) => i.startsWith(owner))
    return certo && text.trim().split('\n').length === 1 ? [] : [path]
  })
  expect(outside).toEqual([])
})
