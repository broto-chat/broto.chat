import { Database } from 'bun:sqlite'
import { expect, test } from 'bun:test'
import mapa from '../nomes-em-ingles.json'
import { Banco } from './index'
import { MIGRACAO_NOMES_EM_INGLES } from './migracaoNomes'
import { MIGRACAO_NOMES_EM_PORTUGUES } from './migracaoNomesInversa'
import { MIGRACOES } from './migracoes'

const INDICE = MIGRACOES.indexOf(MIGRACAO_NOMES_EM_INGLES)
const tabelas = mapa.tables as Record<string, string>
const colunas = mapa.columns as Record<string, string>
const porTabela = mapa.columnsByTable as Record<string, Record<string, string>>
const colunaNova = (t: string, c: string) => porTabela[t]?.[c] ?? (colunas[c] as string)

const ATE = (versao: number) => {
  const sql = new Database(':memory:', { strict: true })
  sql.exec('PRAGMA foreign_keys = ON')
  for (let i = 0; i < versao; i++) sql.exec(MIGRACOES[i] as string)
  return sql
}

const FTS_E_SOMBRAS = /(_search|_busca)(_data|_idx|_docsize|_config|_content)?$/

const reais = (sql: Database) =>
  (
    sql
      .query("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
      .all() as { name: string }[]
  )
    .map((r) => r.name)
    .filter((n) => !FTS_E_SOMBRAS.test(n))

type Info = { name: string; type: string; notnull: number; dflt_value: unknown; pk: number }

const estrutura = (sql: Database) => {
  const out: Record<string, unknown> = {}
  for (const t of reais(sql)) {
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

const semeiaTudo = (sql: Database) => {
  sql.exec('PRAGMA foreign_keys = OFF')
  let k = 0
  for (const t of reais(sql)) {
    const cols = sql.query(`PRAGMA table_info(${t})`).all() as Info[]
    for (let linha = 1; linha <= 2; linha++) {
      const valores = cols.map((c) => {
        k++
        if (t === 'mensagens' && c.name === 'texto') return `ola mundo zebra ${linha}`
        if (/INT/i.test(c.type)) return k
        if (/REAL/i.test(c.type)) return k + 0.5
        return `${t}.${c.name}.${linha}`
      })
      sql
        .query(
          `INSERT INTO ${t} (${cols.map((c) => c.name).join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
        )
        .run(...(valores as never[]))
    }
  }
  sql.exec(`
    INSERT INTO paginas_busca (id, workspace_id, titulo, resumo, tags, corpo)
    VALUES ('pg1', 'w1', 'Guia de zebras', 'resumo', 'tag', 'corpo com girafa'), ('pg2', 'w1', 'Outra', 'r', 't', 'c');
  `)
  sql.exec('PRAGMA foreign_keys = ON')
}

const linhas = (sql: Database, t: string) =>
  sql.query(`SELECT * FROM ${t} ORDER BY 1, 2`).all() as Record<string, unknown>[]

test('the names map covers every table, column and index of the old schema and is a bijection', () => {
  const velho = ATE(INDICE)
  for (const t of reais(velho)) {
    expect(tabelas[t], `table ${t}`).toBeDefined()
    for (const c of velho.query(`PRAGMA table_info(${t})`).all() as Info[])
      expect(colunaNova(t, c.name), `column ${t}.${c.name}`).toBeDefined()
  }
  const indices = (
    velho.query("SELECT name FROM sqlite_master WHERE type = 'index' AND sql IS NOT NULL").all() as {
      name: string
    }[]
  ).map((i) => i.name)
  for (const i of indices) expect((mapa.indexes as Record<string, string>)[i], `index ${i}`).toBeDefined()
  expect(new Set(Object.values(tabelas)).size).toBe(Object.keys(tabelas).length)
  expect(new Set(Object.values(mapa.indexes)).size).toBe(Object.keys(mapa.indexes).length)
})

test('migrating renames tables, columns, indexes and triggers and keeps every row', () => {
  const sql = ATE(INDICE)
  semeiaTudo(sql)
  const antes = Object.fromEntries(reais(sql).map((t) => [t, linhas(sql, t)]))
  const busca = sql
    .query("SELECT COUNT(*) AS n FROM mensagens_busca WHERE mensagens_busca MATCH 'zebra'")
    .get()
  expect(busca).toEqual({ n: 2 })

  sql.exec(MIGRACAO_NOMES_EM_INGLES)

  expect(reais(sql).sort()).toEqual(
    Object.values(tabelas)
      .filter((n) => !FTS_E_SOMBRAS.test(n))
      .sort(),
  )
  for (const [t, rows] of Object.entries(antes)) {
    const depois = linhas(sql, tabelas[t] as string)
    expect(depois.length, t).toBe(rows.length)
    rows.forEach((linha, i) => {
      for (const [c, v] of Object.entries(linha)) expect(depois[i]?.[colunaNova(t, c)], `${t}.${c}`).toBe(v)
    })
  }
  const nomes = (
    sql.query("SELECT name FROM sqlite_master WHERE type IN ('index', 'trigger')").all() as { name: string }[]
  )
    .map((r) => r.name)
    .filter((n) => !n.startsWith('sqlite_'))
  for (const velho of [
    ...Object.keys(mapa.indexes),
    'mensagens_busca_ad',
    'mensagens_busca_ai',
    'mensagens_busca_au',
  ])
    expect(nomes).not.toContain(velho)
  for (const novo of Object.values(mapa.indexes)) expect(nomes).toContain(novo)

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
  const sql = ATE(INDICE)
  const estruturaAntes = estrutura(sql)
  semeiaTudo(sql)
  const antes = Object.fromEntries(reais(sql).map((t) => [t, linhas(sql, t)]))

  sql.exec(MIGRACAO_NOMES_EM_INGLES)
  const estruturaNova = estrutura(sql)
  sql.exec(MIGRACAO_NOMES_EM_PORTUGUES)

  expect(estrutura(sql)).toEqual(estruturaAntes)
  for (const [t, rows] of Object.entries(antes)) expect(linhas(sql, t), t).toEqual(rows)
  expect(
    sql.query("SELECT COUNT(*) AS n FROM mensagens_busca WHERE mensagens_busca MATCH 'zebra'").get(),
  ).toEqual({
    n: 2,
  })
  expect(sql.query("SELECT id FROM paginas_busca WHERE paginas_busca MATCH 'girafa'").all()).toEqual([
    { id: 'pg1' },
  ])

  sql.exec(MIGRACAO_NOMES_EM_INGLES)
  expect(estrutura(sql)).toEqual(estruturaNova)
  expect(linhas(sql, 'messages').length).toBe(2)
})

test('a new database starts at the English schema and equals the one reached by the migration chain', () => {
  const novo = new Banco(':memory:')
  const versao = (novo.sql.query('PRAGMA user_version').get() as { user_version: number }).user_version
  expect(versao).toBe(MIGRACOES.length)
  const completa = ATE(MIGRACOES.length)
  expect(estrutura(novo.sql)).toEqual(estrutura(completa))
  novo.fecha()
})
