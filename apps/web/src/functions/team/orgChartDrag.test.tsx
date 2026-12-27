import { afterAll, beforeEach, expect, test } from 'bun:test'
import type { ReactElement, ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'

const browser = globalThis as unknown as { window?: unknown }
const before = browser.window
browser.window = { addEventListener() {} }
const { api } = await import('../../client/api')
const { change } = await import('../../client/store')
const { ByDepartment, ByPerson } = await import('./OrgChart')
if (before === undefined) delete browser.window
else browser.window = before

type Handlers = {
  className?: string
  children?: ReactNode
  onDragStart?: (e: unknown) => void
  onDrop?: (e: unknown) => void
}

const OPEN = ['ByPerson', 'ByDepartment', 'PersonColumn', 'DepartmentColumn', 'Tree', 'Branch', 'AgentCard']

function Probe({ read }: { read: () => void }) {
  read()
  return null
}

function elements(root: () => ReactElement): Handlers[] {
  const found: Handlers[] = []
  const walk = (node: ReactNode) => {
    if (Array.isArray(node)) return node.forEach(walk)
    if (!node || typeof node !== 'object') return
    const { type, props } = node as ReactElement<Handlers>
    if (typeof type === 'function') {
      if (OPEN.includes(type.name)) walk((type as (p: Handlers) => ReactNode)(props))
      return
    }
    found.push(props)
    walk(props.children)
  }
  renderToStaticMarkup(<Probe read={() => walk(root())} />)
  return found
}

function drag(from: Handlers, to: Handlers) {
  const data = new Map<string, string>()
  const event = {
    dataTransfer: {
      setData: (k: string, v: string) => data.set(k, v),
      getData: (k: string) => data.get(k) ?? '',
    },
    preventDefault: () => {},
    stopPropagation: () => {},
  }
  from.onDragStart?.(event)
  to.onDrop?.(event)
}

const agent = { id: 'a1', nome: 'Nina', setorId: 's1', responsavelId: 'u1', respondeA: null }
const department = (id: string) => ({
  id,
  nome: id,
  cor: 'gold',
  autonomia: {},
  responsavelId: null,
  substitutoId: null,
  supervisorId: null,
})

const batch = api.lote
let sent: unknown[] = []

beforeEach(() => {
  sent = []
  api.lote = (async (_ws: string, changes: unknown[]) => {
    sent.push(...changes)
    return { feitos: [], recusados: [] }
  }) as never
  change(() => ({
    ws: 'w1',
    conta: { pessoa: { id: 'u1' } } as never,
    painel: {
      permissoes: ['agentes.gerenciar'],
      membros: [
        { id: 'u1', nome: 'Ana', cargo: 'owner' },
        { id: 'u2', nome: 'Bia', cargo: 'owner' },
      ],
      setores: [department('s1'), department('s2')],
      agentes: [agent],
    } as never,
  }))
})

afterAll(() => {
  api.lote = batch
  change(() => ({ ws: null, conta: null, painel: null }))
})

const card = (all: Handlers[]) => all.find((p) => p.className?.includes('org-agente ')) as Handlers

test('dropping an agent on another person changes who it answers to', () => {
  const all = elements(() => <ByPerson onOrganize={() => {}} />)
  const people = all.filter((p) => p.className?.includes('org-pessoa'))
  drag(card(all), people[1] as Handlers)
  expect(sent).toEqual([{ id: 'a1', responsavelId: 'u2' }])
})

test('dropping an agent on another department moves it there', () => {
  const all = elements(() => <ByDepartment onOrganize={() => {}} />)
  const departments = all.filter((p) => p.className?.includes('org-setor '))
  drag(card(all), departments[1] as Handlers)
  expect(sent).toEqual([{ id: 'a1', setorId: 's2' }])
})
