import { Database } from 'bun:sqlite'
import { expect, setDefaultTimeout, test } from 'bun:test'
import mapa from '../english-names.json'
import { Db } from './index'
import { PORTUGUESE_NAME_MIGRATION } from './inverseNameMigration'
import { MIGRATIONS } from './migrations'
import { ENGLISH_NAME_MIGRATION } from './nameMigration'

setDefaultTimeout(30_000)

const INDEX = MIGRATIONS.indexOf(ENGLISH_NAME_MIGRATION)
const tables = mapa.tables as Record<string, string>
const columns = mapa.columns as Record<string, string>
const byTable = mapa.columnsByTable as Record<string, Record<string, string>>
const newColumn = (t: string, c: string) => byTable[t]?.[c] ?? (columns[c] as string)

const UNTIL = (version: number) => {
  const sql = new Database(':memory:', { strict: true })
  sql.exec('PRAGMA foreign_keys = ON')
  for (let i = 0; i < version; i++) sql.exec(MIGRATIONS[i] as string)
  return sql
}

const FTS_AND_SHADOWS = /(_search|_busca)(_data|_idx|_docsize|_config|_content)?$/

const real = (sql: Database) =>
  (
    sql
      .query("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
      .all() as { name: string }[]
  )
    .map((r) => r.name)
    .filter((n) => !FTS_AND_SHADOWS.test(n))

type Info = { name: string; type: string; notnull: number; dflt_value: unknown; pk: number }

const structure = (sql: Database) => {
  const out: Record<string, unknown> = {}
  for (const t of real(sql)) {
    out[t] = {
      colunas: (sql.query(`PRAGMA table_info(${t})`).all() as Info[]).map(
        (c) => `${c.name} ${c.type} ${c.notnull} ${c.dflt_value} ${c.pk}`,
      ),
      fks: (
        sql.query(`PRAGMA foreign_key_list(${t})`).all() as {
          table: string
          from: string
          to: string
          on_delete: string
        }[]
      ).map((f) => `${f.from}>${f.table}.${f.to} ${f.on_delete}`),
      indices: (
        sql.query(`PRAGMA index_list(${t})`).all() as { name: string; unique: number; partial: number }[]
      )
        .map((i) => {
          const cols = (sql.query(`PRAGMA index_info(${i.name})`).all() as { name: string }[]).map(
            (c) => c.name,
          )
          return `${i.name.startsWith('sqlite_autoindex') ? 'auto' : i.name} ${i.unique} ${i.partial} ${cols.join(',')}`
        })
        .sort(),
    }
  }
  out.__gatilhos = (
    sql.query("SELECT name, tbl_name FROM sqlite_master WHERE type = 'trigger' ORDER BY name").all() as {
      name: string
      tbl_name: string
    }[]
  ).map((g) => `${g.name} ${g.tbl_name}`)
  out.__virtuais = (
    sql.query("SELECT name FROM sqlite_master WHERE sql LIKE 'CREATE VIRTUAL%' ORDER BY name").all() as {
      name: string
    }[]
  ).map((v) => v.name)
  return out
}

const seedEverything = (sql: Database) => {
  sql.exec('PRAGMA foreign_keys = OFF')
  let k = 0
  for (const t of real(sql)) {
    const cols = sql.query(`PRAGMA table_info(${t})`).all() as Info[]
    for (let line = 1; line <= 2; line++) {
      const values = cols.map((c) => {
        k++
        if (t === 'mensagens' && c.name === 'texto') return `ola mundo zebra ${line}`
        if (/INT/i.test(c.type)) return k
        if (/REAL/i.test(c.type)) return k + 0.5
        return `${t}.${c.name}.${line}`
      })
      sql
        .query(
          `INSERT INTO ${t} (${cols.map((c) => c.name).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
        )
        .run(...(values as never[]))
    }
  }
  sql.exec(`
    INSERT INTO paginas_busca (id, workspace_id, titulo, resumo, tags, corpo)
    VALUES ('pg1', 'w1', 'Guia de zebras', 'resumo', 'tag', 'corpo com girafa'), ('pg2', 'w1', 'Outra', 'r', 't', 'c');
  `)
  sql.exec('PRAGMA foreign_keys = ON')
}

const lines = (sql: Database, t: string) =>
  sql.query(`SELECT * FROM ${t} ORDER BY 1, 2`).all() as Record<string, unknown>[]

test('the names map covers every table, column and index of the old schema and is a bijection', () => {
  const old = UNTIL(INDEX)
  for (const t of real(old)) {
    expect(tables[t], `table ${t}`).toBeDefined()
    for (const c of old.query(`PRAGMA table_info(${t})`).all() as Info[])
      expect(newColumn(t, c.name), `column ${t}.${c.name}`).toBeDefined()
  }
  const indexes = (
    old.query("SELECT name FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL").all() as {
      name: string
    }[]
  ).map((i) => i.name)
  for (const i of indexes) expect((mapa.indexes as Record<string, string>)[i], `index ${i}`).toBeDefined()
  expect(new Set(Object.values(tables)).size).toBe(Object.keys(tables).length)
  expect(new Set(Object.values(mapa.indexes)).size).toBe(Object.keys(mapa.indexes).length)
})

test('migrating renames tables, columns, indexes and triggers and keeps every row', () => {
  const sql = UNTIL(INDEX)
  seedEverything(sql)
  const before = Object.fromEntries(real(sql).map((t) => [t, lines(sql, t)]))
  const search = sql
    .query("SELECT COUNT(*) AS n FROM mensagens_busca WHERE mensagens_busca MATCH 'zebra'")
    .get()
  expect(search).toEqual({ n: 2 })

  sql.exec(ENGLISH_NAME_MIGRATION)

  expect(real(sql).sort()).toEqual(
    Object.values(tables)
      .filter((n) => !FTS_AND_SHADOWS.test(n))
      .sort(),
  )
  for (const [t, rows] of Object.entries(before)) {
    const after = lines(sql, tables[t] as string)
    expect(after.length, t).toBe(rows.length)
    rows.forEach((line, i) => {
      for (const [c, v] of Object.entries(line)) expect(after[i]?.[newColumn(t, c)], `${t}.${c}`).toBe(v)
    })
  }
  const names = (
    sql.query("SELECT name FROM sqlite_master WHERE type IN ('index', 'trigger')").all() as { name: string }[]
  )
    .map((r) => r.name)
    .filter((n) => !n.startsWith('sqlite_'))
  for (const old of [
    ...Object.keys(mapa.indexes),
    'mensagens_busca_ad',
    'mensagens_busca_ai',
    'mensagens_busca_au',
  ])
    expect(names).not.toContain(old)
  for (const fresh of Object.values(mapa.indexes)) expect(names).toContain(fresh)

  expect(
    sql.query("SELECT COUNT(*) AS n FROM messages_search WHERE messages_search MATCH 'zebra'").get(),
  ).toEqual({
    n: 2,
  })
  expect(sql.query("SELECT id FROM pages_search WHERE pages_search MATCH 'girafa'").all()).toEqual([
    { id: 'pg1' },
  ])
  sql.exec("UPDATE messages SET text = 'girafa nova' WHERE text LIKE 'ola mundo zebra 1'")
  expect(
    sql.query("SELECT COUNT(*) AS n FROM messages_search WHERE messages_search MATCH 'zebra'").get(),
  ).toEqual({
    n: 1,
  })
  expect(
    sql.query("SELECT COUNT(*) AS n FROM messages_search WHERE messages_search MATCH 'girafa'").get(),
  ).toEqual({
    n: 1,
  })
})

test('the inverse migration restores the old names with the same structure and data, and goes up again', () => {
  const sql = UNTIL(INDEX)
  const structureBefore = structure(sql)
  seedEverything(sql)
  const before = Object.fromEntries(real(sql).map((t) => [t, lines(sql, t)]))

  sql.exec(ENGLISH_NAME_MIGRATION)
  const newStructure = structure(sql)
  sql.exec(PORTUGUESE_NAME_MIGRATION)

  expect(structure(sql)).toEqual(structureBefore)
  for (const [t, rows] of Object.entries(before)) expect(lines(sql, t), t).toEqual(rows)
  expect(
    sql.query("SELECT COUNT(*) AS n FROM mensagens_busca WHERE mensagens_busca MATCH 'zebra'").get(),
  ).toEqual({
    n: 2,
  })
  expect(sql.query("SELECT id FROM paginas_busca WHERE paginas_busca MATCH 'girafa'").all()).toEqual([
    { id: 'pg1' },
  ])

  sql.exec(ENGLISH_NAME_MIGRATION)
  expect(structure(sql)).toEqual(newStructure)
  expect(lines(sql, 'messages').length).toBe(2)
}, 30_000)

test('a new database starts at the English schema and equals the one reached by the migration chain', () => {
  const fresh = new Db(':memory:')
  const version = (fresh.sql.query('PRAGMA user_version').get() as { user_version: number }).user_version
  expect(version).toBe(MIGRATIONS.length)
  const complete = UNTIL(MIGRATIONS.length)
  expect(structure(fresh.sql)).toEqual(structure(complete))
  fresh.close()
})
