import { Database } from 'bun:sqlite'
import { expect, test } from 'bun:test'
import { VALORES_RENOMEADOS } from '@broto/tipos'
import mapa from '../valores-em-ingles.json'
import { Banco } from './index'
import { MIGRACAO_NOMES_EM_INGLES } from './migracaoNomes'
import { GRUPOS_DE_VALORES, migracaoDeValores, valoresDaColuna } from './migracaoValores'
import { MIGRACOES } from './migracoes'
import { GRUPOS_MIGRADOS } from './migracoesRecentes'

const INDICE = MIGRACOES.indexOf(MIGRACAO_NOMES_EM_INGLES) + 1

const ATE = (versao: number) => {
  const sql = new Database(':memory:', { strict: true })
  sql.exec('PRAGMA foreign_keys = ON')
  for (let i = 0; i < versao; i++) sql.exec(MIGRACOES[i] as string)
  return sql
}

type Info = { name: string; type: string; notnull: number; dflt_value: unknown; pk: number }

const colunas = (sql: Database, tabela: string) =>
  (sql.query(`PRAGMA table_info(${tabela})`).all() as Info[])
    .map((c) => `${c.name} ${c.type} ${c.notnull} ${c.dflt_value} ${c.pk}`)
    .sort()

const indices = (sql: Database) =>
  (
    sql.query("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL").all() as {
      name: string
      sql: string
    }[]
  )
    .map((i) => `${i.name} ${i.sql}`)
    .sort()

const semeia = (sql: Database) => {
  sql.exec(`
    INSERT INTO workspaces (id, name, created_at) VALUES ('w1', 'Estudio', 1);
    INSERT INTO tasks (id, workspace_id, number, title, state, priority, created_at, updated_at) VALUES
      ('t1', 'w1', 1, 'a', 'fazendo', 'alta', 1, 1),
      ('t2', 'w1', 2, 'b', 'revisao', 'baixa', 1, 1),
      ('t3', 'w1', 3, 'c', 'feita', 'normal', 1, 1);
    INSERT INTO tasks (id, workspace_id, number, title, created_at, updated_at) VALUES ('t4', 'w1', 4, 'd', 1, 1);
    INSERT INTO agents (id, workspace_id, name, provider, model, state_since, created_at) VALUES ('a1', 'w1', 'Lia', 'demo', 'demo', 1, 1);
    INSERT INTO routines (id, workspace_id, agent_id, name, schedule, instruction, created_at, trigger_type) VALUES
      ('r1', 'w1', 'a1', 'um', 'uma vez', 'x', 1, 'agenda'),
      ('r2', 'w1', 'a1', 'dois', '0 9 * * *', 'x', 1, 'agenda'),
      ('r3', 'w1', 'a1', 'tres', 'webhook', 'x', 1, 'webhook'),
      ('r4', 'w1', 'a1', 'quatro', 'github:pr', 'x', 1, 'github');
    INSERT INTO routines (id, workspace_id, agent_id, name, schedule, instruction, created_at) VALUES ('r5', 'w1', 'a1', 'cinco', '0 8 * * *', 'x', 1);
  `)
}

const valores = (sql: Database) => ({
  tarefas: sql.query('SELECT id, state, priority FROM tasks ORDER BY id').all(),
  rotinas: sql.query('SELECT id, trigger_type, schedule FROM routines ORDER BY id').all(),
})

const ida = () => GRUPOS_MIGRADOS.map((g) => migracaoDeValores(g, 'ida'))
const volta = () => [...GRUPOS_MIGRADOS].reverse().map((g) => migracaoDeValores(g, 'volta'))

test('the migrations are exactly the groups marked as migrated in the map', () => {
  const marcados = Object.entries(GRUPOS_DE_VALORES)
    .filter(([, g]) => g.status === 'migrated')
    .map(([nome]) => nome)
  expect([...GRUPOS_MIGRADOS].map(String).sort()).toEqual(marcados.sort())
  expect(MIGRACOES.slice(INDICE, INDICE + GRUPOS_MIGRADOS.length)).toEqual(ida())
})

test('every mapped column is a real text column and the map is a bijection', () => {
  const sql = ATE(MIGRACOES.length)
  for (const [nome, grupo] of Object.entries(GRUPOS_DE_VALORES)) {
    for (const [chave, coluna] of Object.entries(grupo.columns)) {
      const [tabela, nomeDaColuna] = chave.split('.') as [string, string]
      const info = (sql.query(`PRAGMA table_info(${tabela})`).all() as Info[]).find(
        (c) => c.name === nomeDaColuna,
      )
      expect(info, `${nome}: ${chave}`).toBeDefined()
      expect(info?.type, chave).toBe('TEXT')
      const novos = Object.values(coluna.values)
      expect(new Set(novos).size, chave).toBe(novos.length)
      for (const antigo of Object.keys(coluna.values)) expect(novos, chave).not.toContain(antigo)
      expect(Object.keys(valoresDaColuna(coluna, 'volta')).sort()).toEqual([...novos].sort())
    }
  }
})

test('the runtime table of renamed values equals the migrated groups of the map', () => {
  const doMapa: Record<string, Record<string, string>> = {}
  for (const g of GRUPOS_MIGRADOS)
    for (const [chave, coluna] of Object.entries(GRUPOS_DE_VALORES[g]?.columns ?? {}))
      doMapa[chave] = coluna.values
  expect(VALORES_RENOMEADOS).toEqual(doMapa as typeof VALORES_RENOMEADOS)
  expect(mapa.groups).toBe(GRUPOS_DE_VALORES as typeof mapa.groups)
})

test('the up migration rewrites stored values and the defaults, and the down migration restores both', () => {
  const sql = ATE(INDICE)
  semeia(sql)
  const estruturaAntes = { tasks: colunas(sql, 'tasks'), routines: colunas(sql, 'routines'), i: indices(sql) }
  const antes = valores(sql)
  expect(antes.tarefas).toEqual([
    { id: 't1', state: 'fazendo', priority: 'alta' },
    { id: 't2', state: 'revisao', priority: 'baixa' },
    { id: 't3', state: 'feita', priority: 'normal' },
    { id: 't4', state: 'a_fazer', priority: 'normal' },
  ])

  for (const m of ida()) sql.exec(m)
  expect(valores(sql)).toEqual({
    tarefas: [
      { id: 't1', state: 'doing', priority: 'high' },
      { id: 't2', state: 'review', priority: 'low' },
      { id: 't3', state: 'done', priority: 'normal' },
      { id: 't4', state: 'todo', priority: 'normal' },
    ],
    rotinas: [
      { id: 'r1', trigger_type: 'schedule', schedule: 'once' },
      { id: 'r2', trigger_type: 'schedule', schedule: '0 9 * * *' },
      { id: 'r3', trigger_type: 'webhook', schedule: 'webhook' },
      { id: 'r4', trigger_type: 'github', schedule: 'github:pr' },
      { id: 'r5', trigger_type: 'schedule', schedule: '0 8 * * *' },
    ],
  })
  const defaults = Object.fromEntries(
    (sql.query('PRAGMA table_info(tasks)').all() as Info[]).map((c) => [c.name, c.dflt_value]),
  )
  expect(defaults.state).toBe("'todo'")
  expect(defaults.priority).toBe("'normal'")
  sql.exec(
    "INSERT INTO tasks (id, workspace_id, number, title, created_at, updated_at) VALUES ('t5', 'w1', 5, 'e', 1, 1)",
  )
  expect(sql.query("SELECT state FROM tasks WHERE id = 't5'").get()).toEqual({ state: 'todo' })
  sql.exec("DELETE FROM tasks WHERE id = 't5'")
  const depois = valores(sql)

  for (const m of volta()) sql.exec(m)
  expect(valores(sql)).toEqual(antes)
  expect({ tasks: colunas(sql, 'tasks'), routines: colunas(sql, 'routines'), i: indices(sql) }).toEqual(
    estruturaAntes,
  )

  for (const m of ida()) sql.exec(m)
  expect(valores(sql)).toEqual(depois)
})

const estruturaDeTudo = (sql: Database) =>
  Object.fromEntries(
    (
      sql
        .query(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
        )
        .all() as { name: string }[]
    )
      .filter((t) => !/_search/.test(t.name))
      .map((t) => [t.name, colunas(sql, t.name)]),
  )

test('all the migrated groups go up and come back on the full schema with the same structure and indexes', () => {
  const sql = ATE(INDICE)
  const antes = { tabelas: estruturaDeTudo(sql), indices: indices(sql) }
  for (const m of ida()) sql.exec(m)
  const subiu = { tabelas: estruturaDeTudo(sql), indices: indices(sql) }
  expect(subiu).not.toEqual(antes)
  for (const m of volta()) sql.exec(m)
  expect({ tabelas: estruturaDeTudo(sql), indices: indices(sql) }).toEqual(antes)
  for (const m of ida()) sql.exec(m)
  expect({ tabelas: estruturaDeTudo(sql), indices: indices(sql) }).toEqual(subiu)
  for (const [chave, coluna] of Object.entries(
    Object.assign({}, ...GRUPOS_MIGRADOS.map((g) => GRUPOS_DE_VALORES[g]?.columns)) as Record<
      string,
      { default?: string; values: Record<string, string> }
    >,
  )) {
    const [tabela, nome] = chave.split('.') as [string, string]
    const info = (sql.query(`PRAGMA table_info(${tabela})`).all() as Info[]).find((c) => c.name === nome)
    if (coluna.default !== undefined)
      expect(info?.dflt_value, chave).toBe(`'${coluna.values[coluna.default] ?? coluna.default}'`)
  }
})

test('rows keep their other columns and the foreign keys keep working after the up migration', () => {
  const sql = ATE(INDICE)
  semeia(sql)
  sql.exec("UPDATE tasks SET agent_id = 'a1', comments = '[1]' WHERE id = 't1'")
  for (const m of ida()) sql.exec(m)
  expect(sql.query("SELECT agent_id, comments, title FROM tasks WHERE id = 't1'").get()).toEqual({
    agent_id: 'a1',
    comments: '[1]',
    title: 'a',
  })
  expect(sql.query('PRAGMA foreign_key_check').all()).toEqual([])
  sql.exec("DELETE FROM agents WHERE id = 'a1'")
  expect(sql.query("SELECT agent_id FROM tasks WHERE id = 't1'").get()).toEqual({ agent_id: null })
})

test('a new database starts with the English defaults', () => {
  const novo = new Banco(':memory:')
  const info = (novo.sql.query('PRAGMA table_info(routines)').all() as Info[]).find(
    (c) => c.name === 'trigger_type',
  )
  expect(info?.dflt_value).toBe("'schedule'")
  novo.fecha()
})

test('message parts stored with the old Portuguese type are read in English, and the queries still find them', () => {
  const b = new Banco(':memory:')
  const p = b.criaPessoa('ana@exemplo.com', 'Ana', 'h')
  const w = b.criaWorkspace('Estudio', p.id)
  const c = b.criaConversa(w.id, 'channel', 'geral', [{ tipo: 'person', id: p.id }])
  const m = b.criaMensagem({ conversaId: c.id, autorTipo: 'agent', autorId: 'a1', texto: 'q', partes: [] })
  b.sql.query('UPDATE messages SET parts = ? WHERE id = ?').run(
    JSON.stringify([
      { tipo: 'escolhas', pergunta: 'Qual?', opcoes: ['A'] },
      { tipo: 'passos', itens: [] },
      { tipo: 'steps', itens: [] },
    ]),
    m.id,
  )
  const lida = b.mensagens(c.id).find((x) => x.id === m.id)
  expect(lida?.partes.map((x) => x.tipo)).toEqual(['choices', 'steps', 'steps'])
  b.fecha()
})
