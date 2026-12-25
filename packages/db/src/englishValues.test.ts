import { Database } from 'bun:sqlite'
import { expect, setDefaultTimeout, test } from 'bun:test'
import { EVENT_DATA_VALUES, RENAMED_GROUPS, RENAMED_TOOLS, RENAMED_VALUES } from '@broto/types'
import mapa from '../english-values.json'
import { Db } from './index'
import { MIGRATIONS } from './migrations'
import { ENGLISH_NAME_MIGRATION } from './nameMigration'
import { MIGRATED_GROUPS } from './recentMigrations'
import { columnValues, fieldValues, VALUE_GROUPS, valueMigration } from './valueMigration'

setDefaultTimeout(30_000)

const INDEX = MIGRATIONS.indexOf(ENGLISH_NAME_MIGRATION) + 1

const UNTIL = (version: number) => {
  const sql = new Database(':memory:', { strict: true })
  sql.exec('PRAGMA foreign_keys = ON')
  for (let i = 0; i < version; i++) sql.exec(MIGRATIONS[i] as string)
  return sql
}

type Info = { name: string; type: string; notnull: number; dflt_value: unknown; pk: number }

const columns = (sql: Database, table: string) =>
  (sql.query(`PRAGMA table_info(${table})`).all() as Info[])
    .map((c) => `${c.name} ${c.type} ${c.notnull} ${c.dflt_value} ${c.pk}`)
    .sort()

const indexes = (sql: Database) =>
  (
    sql.query("SELECT name, sql FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL").all() as {
      name: string
      sql: string
    }[]
  )
    .map((i) => `${i.name} ${i.sql}`)
    .sort()

const seed = (sql: Database) => {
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

const values = (sql: Database) => ({
  tarefas: sql.query('SELECT id, state, priority FROM tasks ORDER BY id').all(),
  rotinas: sql.query('SELECT id, trigger_type, schedule FROM routines ORDER BY id').all(),
})

const ida = () => MIGRATED_GROUPS.map((g) => valueMigration(g, 'ida'))
const rollback = () => [...MIGRATED_GROUPS].reverse().map((g) => valueMigration(g, 'volta'))

test('the migrations are exactly the groups marked as migrated in the map', () => {
  const marked = Object.entries(VALUE_GROUPS)
    .filter(([, g]) => g.status === 'migrated')
    .map(([name]) => name)
  expect([...MIGRATED_GROUPS].map(String).sort()).toEqual(marked.sort())
  const migrations = new Set(ida())
  expect(MIGRATIONS.filter((m) => migrations.has(m))).toEqual(ida())
})

test('every mapped column is a real text column and the map is a bijection', () => {
  const sql = UNTIL(MIGRATIONS.length)
  for (const [name, group] of Object.entries(VALUE_GROUPS)) {
    for (const [key, column] of Object.entries(group.columns)) {
      const [table, columnName] = key.split('.') as [string, string]
      const info = (sql.query(`PRAGMA table_info(${table})`).all() as Info[]).find(
        (c) => c.name === columnName,
      )
      expect(info, `${name}: ${key}`).toBeDefined()
      expect(info?.type, key).toBe('TEXT')
      const fresh = Object.values(column.values)
      expect(new Set(fresh).size, key).toBe(fresh.length)
      for (const old of Object.keys(column.values)) expect(fresh, key).not.toContain(old)
      expect(Object.keys(columnValues(column, 'volta')).sort()).toEqual([...fresh].sort())
    }
    for (const key of Object.keys(group.json ?? {})) {
      const [table, columnName] = key.split('.') as [string, string]
      const info = (sql.query(`PRAGMA table_info(${table})`).all() as Info[]).find(
        (c) => c.name === columnName,
      )
      expect(info?.type, key).toBe('TEXT')
    }
  }
})

test('the runtime table of renamed values equals the migrated groups of the map', () => {
  const ofMap: Record<string, Record<string, string>> = {}
  for (const g of MIGRATED_GROUPS) {
    const group = VALUE_GROUPS[g]
    for (const [key, column] of Object.entries({ ...group?.columns, ...group?.json }))
      ofMap[key] = column.values
    Object.assign(ofMap, group?.values)
  }
  expect(RENAMED_VALUES).toEqual(ofMap as typeof RENAMED_VALUES)
  expect(mapa.groups).toBe(VALUE_GROUPS as typeof mapa.groups)
})

test('the stored data paths of events in the runtime equal the ones the migration rewrites', () => {
  const ofMap = (VALUE_GROUPS.data?.paths ?? []).filter((p) => p.table === 'events')
  expect(JSON.stringify(EVENT_DATA_VALUES.map((r) => ({ table: 'events', ...r })))).toBe(
    JSON.stringify(ofMap),
  )
  for (const p of Object.values(VALUE_GROUPS).flatMap((g) => g.paths ?? []))
    if (p.field)
      expect(JSON.stringify(fieldValues(p.field)), p.field).toBe(
        JSON.stringify((RENAMED_VALUES as Record<string, unknown>)[p.field]),
      )
})

test('the up migration rewrites stored values and the defaults, and the down migration restores both', () => {
  const sql = UNTIL(INDEX)
  seed(sql)
  const structureBefore = {
    tasks: columns(sql, 'tasks'),
    routines: columns(sql, 'routines'),
    i: indexes(sql),
  }
  const before = values(sql)
  expect(before.tarefas).toEqual([
    { id: 't1', state: 'fazendo', priority: 'alta' },
    { id: 't2', state: 'revisao', priority: 'baixa' },
    { id: 't3', state: 'feita', priority: 'normal' },
    { id: 't4', state: 'a_fazer', priority: 'normal' },
  ])

  for (const m of ida()) sql.exec(m)
  expect(values(sql)).toEqual({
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
  const after = values(sql)

  for (const m of rollback()) sql.exec(m)
  expect(values(sql)).toEqual(before)
  expect({ tasks: columns(sql, 'tasks'), routines: columns(sql, 'routines'), i: indexes(sql) }).toEqual(
    structureBefore,
  )

  for (const m of ida()) sql.exec(m)
  expect(values(sql)).toEqual(after)
})

const everythingStructure = (sql: Database) =>
  Object.fromEntries(
    (
      sql
        .query(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
        )
        .all() as { name: string }[]
    )
      .filter((t) => !/_search/.test(t.name))
      .map((t) => [t.name, columns(sql, t.name)]),
  )

test('all the migrated groups go up and come back on the full schema with the same structure and indexes', () => {
  const sql = UNTIL(INDEX)
  const before = { tabelas: everythingStructure(sql), indices: indexes(sql) }
  for (const m of ida()) sql.exec(m)
  const rose = { tabelas: everythingStructure(sql), indices: indexes(sql) }
  expect(rose).not.toEqual(before)
  for (const m of rollback()) sql.exec(m)
  expect({ tabelas: everythingStructure(sql), indices: indexes(sql) }).toEqual(before)
  for (const m of ida()) sql.exec(m)
  expect({ tabelas: everythingStructure(sql), indices: indexes(sql) }).toEqual(rose)
  for (const [key, column] of Object.entries(
    Object.assign({}, ...MIGRATED_GROUPS.map((g) => VALUE_GROUPS[g]?.columns)) as Record<
      string,
      { default?: string; values: Record<string, string> }
    >,
  )) {
    const [table, name] = key.split('.') as [string, string]
    const info = (sql.query(`PRAGMA table_info(${table})`).all() as Info[]).find((c) => c.name === name)
    if (column.default !== undefined)
      expect(info?.dflt_value, key).toBe(`'${column.values[column.default] ?? column.default}'`)
  }
})

test('rows keep their other columns and the foreign keys keep working after the up migration', () => {
  const sql = UNTIL(INDEX)
  seed(sql)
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
  const fresh = new Db(':memory:')
  const info = (fresh.sql.query('PRAGMA table_info(routines)').all() as Info[]).find(
    (c) => c.name === 'trigger_type',
  )
  expect(info?.dflt_value).toBe("'schedule'")
  fresh.close()
})

test('message parts stored with the old Portuguese type are read in English, and the queries still find them', () => {
  const b = new Db(':memory:')
  const p = b.createPerson('ana@exemplo.com', 'Ana', 'h')
  const w = b.createWorkspace('Estudio', p.id)
  const c = b.createConversation(w.id, 'channel', 'geral', [{ tipo: 'person', id: p.id }])
  const m = b.createMessage({ conversaId: c.id, autorTipo: 'agent', autorId: 'a1', texto: 'q', partes: [] })
  b.sql.query('UPDATE messages SET parts = ? WHERE id = ?').run(
    JSON.stringify([
      { tipo: 'escolhas', pergunta: 'Qual?', opcoes: ['A'] },
      { tipo: 'passos', itens: [] },
      { tipo: 'steps', itens: [] },
    ]),
    m.id,
  )
  const read = b.messages(c.id).find((x) => x.id === m.id)
  expect(read?.partes.map((x) => x.tipo)).toEqual(['choices', 'steps', 'steps'])
  b.close()
})

test('an agent saved with the effort in Portuguese after the migration is read in English', () => {
  const db = new Db()
  const owner = db.createPerson('rita@a.com', 'Rita', 'x')
  const w = db.createWorkspace('Time', owner.id)
  const a = db.createAgent(w.id, {
    nome: 'Teo',
    funcao: '',
    cor: 'ouro',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
  })
  for (const [saved, read] of [
    ['baixo', 'low'],
    ['medio', 'medium'],
    ['alto', 'high'],
  ]) {
    db.sql.query('UPDATE agents SET effort = ? WHERE id = ?').run(saved as string, a.id)
    expect(db.agent(a.id)?.esforco).toBe(read as 'low')
    expect(db.agents(w.id)[0]?.esforco).toBe(read as 'low')
  }
})

test('the access levels of uses, conversation scopes and the agent JSON go up and come back', () => {
  const sql = UNTIL(INDEX)
  seed(sql)
  sql.exec(`
    INSERT INTO conversations (id, workspace_id, type, name, created_at) VALUES ('c1', 'w1', 'canal', 'g', 1);
    INSERT INTO conversation_scope (conversation_id, agent_id, group_name, access, previous, created_at) VALUES
      ('c1', 'a1', 'arquivos', 'ler', 'escrever', 1),
      ('c1', 'a1', 'web', 'nenhum', NULL, 1);
    INSERT INTO connections (id, workspace_id, app, name, slug, transport, url, authentication, state, created_at, updated_at) VALUES ('k1', 'w1', 'github', 'x', 'x', 'http', 'u', 'nenhuma', 'ligada', 1, 1);
    INSERT INTO connection_uses (id, workspace_id, connection_id, tool, title, agent_id, run_id, level, ok, duration_ms, at) VALUES
      ('u1', 'w1', 'k1', 't', 't', 'a1', 'r', 'ler', 1, 1, 1),
      ('u2', 'w1', 'k1', 't', 't', 'a1', 'r', 'escrever', 1, 1, 2);
  `)
  const set = (access: string) => sql.query("UPDATE agents SET access = ? WHERE id = 'a1'").run(access)
  const read = () => ({
    agent: sql.query("SELECT access FROM agents WHERE id = 'a1'").get(),
    scope: sql.query('SELECT group_name, access, previous FROM conversation_scope ORDER BY group_name').all(),
    uses: sql.query('SELECT id, level FROM connection_uses ORDER BY id').all(),
  })
  set('{"arquivos":"escrever","web":"ler","cofre":"nenhum","app:k1":"escrever"}')
  const before = read()
  for (const m of ida()) sql.exec(m)
  expect(read()).toEqual({
    agent: { access: '{"arquivos":"write","web":"read","cofre":"none","app:k1":"write"}' },
    scope: [
      { group_name: 'arquivos', access: 'read', previous: 'write' },
      { group_name: 'web', access: 'none', previous: null },
    ],
    uses: [
      { id: 'u1', level: 'read' },
      { id: 'u2', level: 'write' },
    ],
  })
  for (const m of rollback()) sql.exec(m)
  expect(read()).toEqual(before)
  for (const m of ida()) sql.exec(m)
  set('{}')
  sql.exec(valueMigration('access', 'ida'))
  expect(read().agent).toEqual({ access: '{}' })
  set('not json')
  sql.exec(valueMigration('access', 'ida'))
  expect(read().agent).toEqual({ access: 'not json' })
})

test('the data of events and changes go up and come back, and what is not an old value stays', () => {
  const sql = UNTIL(INDEX)
  seed(sql)
  const event = (id: string, type: string, data: string) =>
    sql
      .query(
        "INSERT INTO events (id, workspace_id, type, actor_type, summary, data, created_at) VALUES (?, 'w1', ?, 'pessoa', 's', ?, 1)",
      )
      .run(id, type, data)
  event('e1', 'aprovacao.aprovada', '{"metodo":"segurar","onde":"caixa","irreversivel":true}')
  event('e2', 'aprovacao.ignorada', '{"estado":"aprovada","tentou":"recusada","metodo":"toque","onde":null}')
  event('e3', 'conversa.escopo.reduzido', '{"grupo":"web","de":"escrever","para":"nenhum"}')
  event('e4', 'comando.executado', '{"onde":"maquina","codigo":0}')
  event(
    'e5',
    'agente.alterado',
    '{"antes":{"esforco":"alto","acessos":{"web":"ler","cofre":"nenhum"}},"depois":{"esforco":"baixo"}}',
  )
  event('e6', 'maquina.criada', '{"tipo":"servidor"}')
  event('e7', 'pessoa.entrou', '{"onde":"maquina"}')
  event('e8', 'aprovacao.aprovada', 'not json')
  const change = (id: string, target: string, before: string | null, after: string) =>
    sql
      .query(
        "INSERT INTO changes (id, workspace_id, target_type, target_id, action, before_data, after_data, author_type, created_at) VALUES (?, 'w1', ?, 't', 'alterar', ?, ?, 'pessoa', 1)",
      )
      .run(id, target, before, after)
  change(
    'h1',
    'agente',
    '{"esforco":"medio","acessos":{"web":"escrever"}}',
    '{"esforco":"alto","modelo":"padrão"}',
  )
  change('h2', 'pessoa', null, '{"cargo":"dono"}')
  change('h3', 'rotina', '{"quando":"uma vez"}', '{"quando":"0 9 * * *"}')
  const read = () => ({
    events: sql.query('SELECT id, data FROM events ORDER BY id').all(),
    changes: sql.query('SELECT id, before_data, after_data FROM changes ORDER BY id').all(),
  })
  const before = read()
  for (const m of ida()) sql.exec(m)
  const after = read()
  expect(after.events).toEqual([
    { id: 'e1', data: '{"metodo":"hold","onde":"inbox","irreversivel":true}' },
    { id: 'e2', data: '{"estado":"approved","tentou":"declined","metodo":"tap","onde":null}' },
    { id: 'e3', data: '{"grupo":"web","de":"write","para":"none"}' },
    { id: 'e4', data: '{"onde":"machine","codigo":0}' },
    {
      id: 'e5',
      data: '{"antes":{"esforco":"high","acessos":{"web":"read","cofre":"none"}},"depois":{"esforco":"low"}}',
    },
    { id: 'e6', data: '{"tipo":"server"}' },
    { id: 'e7', data: '{"onde":"maquina"}' },
    { id: 'e8', data: 'not json' },
  ])
  expect(after.changes).toEqual([
    {
      id: 'h1',
      before_data: '{"esforco":"medium","acessos":{"web":"write"}}',
      after_data: '{"esforco":"high","modelo":"default"}',
    },
    { id: 'h2', before_data: null, after_data: '{"cargo":"owner"}' },
    { id: 'h3', before_data: '{"quando":"once"}', after_data: '{"quando":"0 9 * * *"}' },
  ])
  for (const m of rollback()) sql.exec(m)
  expect(read()).toEqual(before)
})

test('an event written with the old words is read in English', () => {
  const db = new Db()
  const owner = db.createPerson('rita@a.com', 'Rita', 'x')
  const w = db.createWorkspace('Time', owner.id)
  const e = db.register({
    workspaceId: w.id,
    tipo: 'aprovacao.aprovada',
    atorTipo: 'person',
    atorId: owner.id,
    resumo: 's',
    dados: {},
  })
  db.sql
    .query('UPDATE events SET data = ? WHERE id = ?')
    .run('{"metodo":"segurar","onde":"celular","irreversivel":false}', e.id)
  const read = db.events(w.id, 10, { tipo: 'aprovacao.' })[0]
  expect(read?.dados).toEqual({ metodo: 'hold', onde: 'phone', irreversivel: false })
})

test('the target of watchers goes up and comes back, and old rows are read in English', () => {
  const sql = UNTIL(INDEX)
  seed(sql)
  sql.exec(`
    INSERT INTO watchers (id, workspace_id, agent_id, type, target, reason, state, next_at, expires_at, created_at) VALUES
      ('v1', 'w1', 'a1', 'gancho', '{"repetir":true,"chamadas":2}', '', 'ativa', 1, 2, 1),
      ('v2', 'w1', 'a1', 'gancho', '{"repetir":false,"chamadas":0}', '', 'ativa', 1, 2, 1),
      ('v3', 'w1', 'a1', 'pagina', '{"url":"https://a.b","condicao":"aparecer","texto":"x"}', '', 'ativa', 1, 2, 1),
      ('v4', 'w1', 'a1', 'pagina', '{"url":"https://a.b","condicao":"change"}', '', 'ativa', 1, 2, 1),
      ('v5', 'w1', 'a1', 'processo', '{"processo":"p"}', '', 'ativa', 1, 2, 1);
  `)
  const read = () => sql.query('SELECT id, target FROM watchers ORDER BY id').all()
  const before = read()
  for (const m of ida()) sql.exec(m)
  expect(read()).toEqual([
    { id: 'v1', target: '{"chamadas":2,"repeat":true}' },
    { id: 'v2', target: '{"chamadas":0,"repeat":false}' },
    { id: 'v3', target: '{"url":"https://a.b","condicao":"appear","texto":"x"}' },
    { id: 'v4', target: '{"url":"https://a.b","condicao":"change"}' },
    { id: 'v5', target: '{"processo":"p"}' },
  ])
  for (const m of rollback()) sql.exec(m)
  expect(JSON.parse((read()[0] as { target: string }).target)).toEqual({ repetir: true, chamadas: 2 })
  expect(JSON.parse((read()[2] as { target: string }).target).condicao).toBe('aparecer')
  expect(read().map((r) => (r as { id: string }).id)).toEqual((before as { id: string }[]).map((r) => r.id))
})

test('a watcher stored with the old target is read in English', () => {
  const db = new Db()
  const owner = db.createPerson('rita@a.com', 'Rita', 'x')
  const w = db.createWorkspace('Time', owner.id)
  const a = db.createAgent(w.id, {
    nome: 'Teo',
    funcao: '',
    cor: 'ouro',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
  })
  const v = db.createWatcher({
    workspaceId: w.id,
    agenteId: a.id,
    conversaId: null,
    threadId: null,
    pessoaId: null,
    tipo: 'hook',
    alvo: {},
    motivo: '',
    proximaEm: 1,
    expiraEm: 2,
    tokenHash: 'h',
  })
  db.sql.query('UPDATE watchers SET target = ? WHERE id = ?').run('{"repetir":true,"chamadas":1}', v.id)
  expect(db.watcher(v.id)?.alvo).toEqual({ repeat: true, chamadas: 1 })
})

const TOOL_GROUPS = Object.entries(VALUE_GROUPS)
  .filter(([name]) => name.startsWith('tools-'))
  .map(([name]) => name)

const toolRows = (sql: Database) => ({
  approvals: sql.query('SELECT id, tool FROM approvals ORDER BY id').all(),
  effects: sql.query('SELECT id, tool FROM effects ORDER BY id').all(),
  agents: sql.query('SELECT id, access, always_approved, autonomy FROM agents ORDER BY id').all(),
  departments: sql.query('SELECT id, autonomy FROM departments ORDER BY id').all(),
  workspaces: sql.query('SELECT id, settings FROM workspaces ORDER BY id').all(),
  scope: sql.query('SELECT group_name FROM conversation_scope ORDER BY group_name').all(),
})

test('the tool groups of the map are a bijection and never reuse an old name as a new one', () => {
  const seen = new Set<string>()
  for (const name of TOOL_GROUPS) {
    const group = VALUE_GROUPS[name]
    for (const map of [group?.toolNames ?? {}, group?.groupIds ?? {}]) {
      const fresh = Object.values(map)
      expect(new Set(fresh).size, name).toBe(fresh.length)
      for (const [old, now] of Object.entries(map)) {
        expect(seen.has(old), `${name}: ${old}`).toBe(false)
        expect(Object.keys(map), name).not.toContain(now)
      }
    }
    for (const old of Object.keys(group?.toolNames ?? {})) seen.add(old)
  }
  expect(seen.size).toBeGreaterThan(90)
})

test('the tool names and group ids stored in approvals, effects, agents, policies and scopes go up and come back', () => {
  const sql = UNTIL(INDEX)
  seed(sql)
  const old = (name: string) => {
    for (const g of TOOL_GROUPS) if (VALUE_GROUPS[g]?.toolNames?.[name]) return name
    throw new Error(name)
  }
  const [read, move, run] = [old('ler_arquivo'), old('mover_tarefa'), old('rodar_comando')]
  const rules = (...targets: string[]) =>
    JSON.stringify({
      modo: null,
      regras: targets.map((alvo) => ({ alvo, decisao: 'negar' })),
      temporario: null,
    })
  sql.exec(`
    INSERT INTO conversations (id, workspace_id, type, name, created_at) VALUES ('c1', 'w1', 'canal', 'g', 1);
    INSERT INTO runs (id, workspace_id, agent_id, request, state, created_at, updated_at) VALUES ('r1', 'w1', 'a1', 'x', 'pronta', 1, 1);
    INSERT INTO approvals (id, workspace_id, run_id, agent_id, tool, call_id, title, risk, created_at) VALUES
      ('p1', 'w1', 'r1', 'a1', '${run}', 'k1', 't', 'baixo', 1),
      ('p2', 'w1', 'r1', 'a1', 'git__create_issue', 'k2', 't', 'baixo', 1);
    INSERT INTO effects (id, workspace_id, run_id, call_id, tool, state, created_at, updated_at) VALUES
      ('f1', 'w1', 'r1', 'k1', '${move}', 'feito', 1, 1);
    INSERT INTO conversation_scope (conversation_id, agent_id, group_name, access, created_at) VALUES
      ('c1', 'a1', 'arquivos', 'ler', 1), ('c1', 'a1', 'web', 'ler', 1);
    INSERT INTO departments (id, workspace_id, name, created_at) VALUES ('d1', 'w1', 'D', 1);
  `)
  sql
    .query("UPDATE agents SET access = ?, always_approved = ?, autonomy = ? WHERE id = 'a1'")
    .run(
      '{"arquivos":"escrever","web":"ler","app:k1":"escrever","tarefas":"nenhum"}',
      JSON.stringify([read, move, 'git__create_issue@abc']),
      rules(`ferramenta:${read}`, 'cat:dinheiro', 'ferramenta:git__create_issue'),
    )
  sql.query("UPDATE departments SET autonomy = ? WHERE id = 'd1'").run(rules(`ferramenta:${run}`))
  sql
    .query("UPDATE workspaces SET settings = ? WHERE id = 'w1'")
    .run(JSON.stringify({ fuso: 'UTC', autonomia: JSON.parse(rules(`ferramenta:${move}`, 'cat:tarefas')) }))
  const before = toolRows(sql)
  for (const g of TOOL_GROUPS) sql.exec(valueMigration(g, 'ida'))
  const after = toolRows(sql)
  const fresh = (group: string, name: string) => VALUE_GROUPS[group]?.toolNames?.[name]
  expect(after.approvals).toEqual([
    { id: 'p1', tool: fresh('tools-commands', run) },
    { id: 'p2', tool: 'git__create_issue' },
  ])
  expect(after.effects).toEqual([{ id: 'f1', tool: fresh('tools-tasks', move) }])
  expect(after.scope).toEqual([{ group_name: 'files' }, { group_name: 'web' }])
  const agent = after.agents[0] as { access: string; always_approved: string; autonomy: string }
  expect(JSON.parse(agent.access)).toEqual({
    files: 'escrever',
    web: 'ler',
    'app:k1': 'escrever',
    tasks: 'nenhum',
  })
  expect(JSON.parse(agent.always_approved)).toEqual([
    fresh('tools-files', read),
    fresh('tools-tasks', move),
    'git__create_issue@abc',
  ])
  expect(JSON.parse(agent.autonomy).regras.map((r: { alvo: string }) => r.alvo)).toEqual([
    `ferramenta:${fresh('tools-files', read)}`,
    'cat:dinheiro',
    'ferramenta:git__create_issue',
  ])
  expect(JSON.parse((after.departments[0] as { autonomy: string }).autonomy).regras[0].alvo).toBe(
    `ferramenta:${fresh('tools-commands', run)}`,
  )
  const settings = JSON.parse((after.workspaces[0] as { settings: string }).settings)
  expect(settings.fuso).toBe('UTC')
  expect(settings.autonomia.regras).toEqual([
    { alvo: `ferramenta:${fresh('tools-tasks', move)}`, decisao: 'negar' },
    { alvo: 'cat:tarefas', decisao: 'negar' },
  ])
  for (const g of [...TOOL_GROUPS].reverse()) sql.exec(valueMigration(g, 'volta'))
  expect(toolRows(sql)).toEqual(before)
})

test('the tool migration leaves alone what it does not understand', () => {
  const sql = UNTIL(INDEX)
  seed(sql)
  const rows = [
    ['not json', 'not json', 'not json'],
    ['[]', '{}', '{}'],
    ['{"a":1}', '[1,"x"]', '{"regras":"x"}'],
    ['{"arquivos":1}', '[1,"ler_arquivo"]', '{"regras":[{"alvo":5}]}'],
  ]
  for (const [access, always, autonomy] of rows) {
    sql
      .query("UPDATE agents SET access = ?, always_approved = ?, autonomy = ? WHERE id = 'a1'")
      .run(access as string, always as string, autonomy as string)
    const before = sql.query("SELECT access, always_approved, autonomy FROM agents WHERE id = 'a1'").get()
    for (const g of TOOL_GROUPS) sql.exec(valueMigration(g, 'ida'))
    expect(sql.query("SELECT access, always_approved, autonomy FROM agents WHERE id = 'a1'").get()).toEqual(
      before,
    )
  }
})

test('the runtime tool and group names equal the migrated tool groups of the map', () => {
  const migrated = TOOL_GROUPS.filter((g) => VALUE_GROUPS[g]?.status === 'migrated')
  const union = (key: 'toolNames' | 'groupIds') =>
    Object.assign({}, ...migrated.map((g) => VALUE_GROUPS[g]?.[key]))
  expect(RENAMED_TOOLS).toEqual(union('toolNames'))
  expect(RENAMED_GROUPS).toEqual(union('groupIds'))
})
