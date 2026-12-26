import { expect, test } from 'bun:test'
import {
  type Action,
  categoryOf,
  DEFAULT_WORKSPACE_POLICY,
  decide,
  RENAMED_GROUPS,
  RENAMED_TOOLS,
  TOOL_GROUPS,
} from '@broto/types'
import { demandUnderBridge } from './demandUnderBridge'
import { englishTurns, type Turn } from './history'
import { USE_TOOL } from './toolSearch'
import { askPerson, TOOLS, tool, validAlways } from './tools'

const PAIRS = Object.entries(RENAMED_TOOLS)

test('no tool and no group is still called by an old name', () => {
  const names = new Set(TOOLS.map((f) => f.nome))
  const groups = new Set([...TOOLS.map((f) => f.grupo), ...TOOL_GROUPS.map((g) => g.id)])
  for (const [old] of PAIRS) expect(names.has(old), old).toBe(false)
  for (const [old] of Object.entries(RENAMED_GROUPS)) expect(groups.has(old), old).toBe(false)
})

test('an old tool name finds the tool, and what is still asked of a person stays so', () => {
  for (const [old, fresh] of PAIRS) {
    const found = tool(old)
    if (!found) continue
    expect(found.nome, old).toBe(fresh)
    expect(askPerson(old), old).toBe(askPerson(fresh))
  }
})

test('the approved list accepts the old names and keeps the new ones once', () => {
  const kit = TOOLS.filter((f) => PAIRS.some(([, fresh]) => fresh === f.nome))
  const fresh = kit.map((f) => f.nome)
  const old = PAIRS.filter(([, now]) => fresh.includes(now)).map(([o]) => o)
  expect(validAlways([...old, ...fresh], kit).sort()).toEqual([...fresh].sort())
})

test('a rule that targets an old tool name still decides for the tool', () => {
  const action = (ferramenta: string): Action => ({
    ferramenta,
    categoria: 'arquivos',
    risco: 'low',
    nivel: 'write',
  })
  for (const [old, fresh] of PAIRS) {
    const layers = {
      workspace: {
        ...DEFAULT_WORKSPACE_POLICY,
        regras: [{ alvo: `ferramenta:${fresh}` as const, decisao: 'negar' as const }],
      },
      agente: {
        nome: 'Teo',
        politica: { modo: null, regras: [], temporario: null },
        sempreAprovado: [],
      },
    }
    expect(decide(action(fresh), layers).decisao, old).toBe('negar')
  }
})

test('the history of a run with old names is read with the new ones', () => {
  const [old, fresh] = PAIRS[0] as [string, string]
  const turns: Turn[] = [
    { papel: 'usuario', texto: 'oi' },
    { papel: 'assistente', texto: '', chamadas: [{ id: 'c1', nome: old, argumentos: {} }] },
    { papel: 'ferramenta', resultados: [{ chamadaId: 'c1', nome: old, conteudo: 'ok' }] },
  ]
  const read = englishTurns(turns)
  expect(read[1]).toMatchObject({ chamadas: [{ nome: fresh }] })
  expect(read[2]).toMatchObject({ resultados: [{ nome: fresh }] })
  expect(read[0]).toBe(turns[0])
})

test('the bridge accepts the old name of a tool', async () => {
  const seen: string[] = []
  const bridge = demandUnderBridge({
    execucaoId: 'r1',
    kit: [],
    adiados: new Set(),
    chama: async (name) => {
      seen.push(name)
      return { texto: 'ok' }
    },
  })
  for (const [old, fresh] of PAIRS) {
    if (fresh === USE_TOOL) continue
    await bridge.chama(old, {})
    expect(seen.at(-1), old).toBe(fresh)
  }
})

test('a new name does not move a tool to another action category', () => {
  for (const [old, fresh] of PAIRS) {
    const found = tool(fresh)
    if (!found) continue
    const before = categoryOf({
      nome: old,
      grupo: found.grupo,
      doApp: found.grupo.startsWith('app'),
    })
    const now = categoryOf({ nome: found.nome, grupo: found.grupo, doApp: found.grupo.startsWith('app') })
    expect(now, old).toBe(before)
  }
})
