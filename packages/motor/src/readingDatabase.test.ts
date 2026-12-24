/**
 * Consulta só de leitura: as conferências do SQL, sem banco, e uma rodada contra um Postgres de
 * verdade quando os binários existem na máquina (initdb numa pasta temporária, só por socket local).
 */

import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { temporaryFolder } from '@broto/tipos/temporary'
import {
  checkQuery,
  databaseAddress,
  formatLines,
  MAX_LINES,
  onlyCode,
  readingOnlyQuery,
} from './readingDatabase'

const reason = (sql: string) => {
  const c = checkQuery(sql)
  return c.ok ? 'ok' : c.motivo
}

describe('SQL check', () => {
  test('accepts read, with or without ; at the end, comment and text with ;', () => {
    expect(reason('SELECT 1;')).toBe('ok')
    expect(reason("select * from t where nome = 'a;b' -- fim; aqui\n")).toBe('ok')
    expect(reason('/* nota; */ WITH x AS (SELECT 1) SELECT * FROM x')).toBe('ok')
    expect(reason('EXPLAIN SELECT * FROM t')).toBe('ok')
    expect(reason('(SELECT 1) UNION (SELECT 2)')).toBe('ok')
    expect(reason('select $$a;b$$, $tag$x;y$tag$')).toBe('ok')
  })

  test('refuses write, two statements and functions with side effects', () => {
    expect(reason('DELETE FROM t')).toContain('read-only queries only')
    expect(reason('SELECT 1; DROP TABLE t')).toContain('one statement at a time')
    expect(reason('SELECT 1; -- x\nUPDATE t SET a = 1')).toContain('one statement at a time')
    expect(reason('SELECT pg_terminate_backend(123)')).toContain('pg_terminate_backend')
    expect(reason("SELECT set_config('transaction_read_only', 'off', true)")).toContain('set_config')
    expect(reason('SELECT * INTO nova FROM t')).toContain('INTO')
    expect(reason('SET transaction_read_only = off')).toContain('read-only queries only')
    expect(reason("SELECT 'sem fim")).toContain('sem fim')
    expect(reason('   ')).toContain('empty')
  })

  test('refuses a forbidden function with a quoted name or unicode escape', () => {
    for (const q of [
      'select "pg_read_file"(\'/etc/passwd\')',
      "select pg_catalog.\"set_config\"('a', 'b', false)",
      'select U&"pg_read_file"(\'/etc/passwd\')',
      'select u&"\\0070g_read_file"(\'/etc/passwd\')',
    ])
      expect(checkQuery(q).ok).toBe(false)
    expect(checkQuery('select "pg_read_file" from t').ok).toBe(true)
  })

  test('refuses a function that runs a query received as text and pg_sleep, with variants', () => {
    for (const q of [
      "select query_to_xml('select pg_read_file(''/etc/passwd'')', true, false, '')",
      "select QUERY_TO_XML ('select 1', true, false, '')",
      "select pg_catalog.query_to_xml_and_xmlschema('select 1', true, false, '')",
      "select table_to_xml('t', true, false, '')",
      "select cursor_to_xml('c', 1, true, false, '')",
      "select \"query_to_xml\"('select 1', true, false, '')",
      'select pg_sleep(100)',
      'select PG_SLEEP\n(100)',
      'select pg_sleep/**/(100)',
      "select pg_catalog.pg_sleep_for('1 hour')",
      "select pg_sleep_until('infinity')",
      'select 1 where (select pg_sleep(5)) is null',
    ])
      expect(checkQuery(q).ok).toBe(false)
  })

  test('consultas de leitura normais seguem passando', () => {
    for (const q of [
      "select id, nome from clientes where criado_em > now() - interval '7 days'",
      'with x as (select 1) select * from x',
      "select count(*) from pedidos where status = 'pg_sleep(1)'",
      'select sleep, to_xml from t',
      'select * from pg_stat_activity',
      'explain select * from clientes',
    ])
      expect(checkQuery(q).ok).toBe(true)
  })

  test('onlyCode hides the content of strings and comments', () => {
    expect(onlyCode('select \'drop; table\' /* ; */ from "a;b"')).toBe('select \'\'   from "x"')
  })

  test('address: postgres only', () => {
    expect(databaseAddress('postgres://u:s@db.interno:5432/app').hostname).toBe('db.interno')
    expect(() => databaseAddress('mysql://u:s@h/db')).toThrow('Postgres databases only')
    expect(() => databaseAddress('não é endereço')).toThrow('is not a database address')
  })

  test('formats with tab, NULL, date and cut', () => {
    const t = formatLines(
      [
        { id: 1, nome: 'Ana\nSilva', em: new Date('2026-12-15T12:00:00Z'), extra: null },
        { id: 2, nome: 'Bia', em: new Date('2026-12-16T12:00:00Z'), extra: { a: 1 } },
      ],
      true,
    )
    expect(t).toContain('id\tnome\tem\textra')
    expect(t).toContain('1\tAna Silva\t2026-12-15T12:00:00.000Z\tNULL')
    expect(t).toContain('{"a":1}')
    expect(t).toContain('2 rows (truncated')
    expect(formatLines([], false)).toBe('No rows.')
  })
})

const BIN = '/usr/lib/postgresql/16/bin'
const hasPostgres =
  existsSync(join(BIN, 'postgres')) && existsSync(join(BIN, 'initdb')) && process.getuid?.() !== 0

describe.skipIf(!hasPostgres)('contra um Postgres de verdade', () => {
  const dir = temporaryFolder('broto-pg-')
  let proc: ReturnType<typeof Bun.spawn> | null = null
  const port = 54_000 + Math.floor(Math.random() * 1000)
  const url = `postgres://broto@localhost:${port}/postgres?host=${encodeURIComponent(dir)}`

  beforeAll(async () => {
    Bun.spawnSync([join(BIN, 'initdb'), '-D', join(dir, 'dados'), '-U', 'broto', '-A', 'trust'], {
      stdout: 'ignore',
    })
    proc = Bun.spawn(
      [
        join(BIN, 'postgres'),
        '-D',
        join(dir, 'dados'),
        '-k',
        dir,
        '-p',
        String(port),
        '-c',
        'listen_addresses=',
      ],
      { stdout: 'ignore', stderr: 'ignore' },
    )
    for (let i = 0; i < 50 && !existsSync(join(dir, `.s.PGSQL.${port}`)); i++) await Bun.sleep(100)
    const { SQL } = await import('bun')
    const sql = new SQL(url)
    await sql.unsafe('CREATE TABLE pessoas (id int primary key, nome text)')
    await sql.unsafe('CREATE SEQUENCE contador')
    await sql.unsafe("INSERT INTO pessoas SELECT g, 'p' || g FROM generate_series(1, 500) g")
    await sql.close()
  })
  afterAll(() => {
    proc?.kill()
    rmSync(dir, { recursive: true, force: true })
  })

  test('reads, cuts at 200 lines and refuses write even when disguised', async () => {
    const r = await readingOnlyQuery(url, 'SELECT id, nome FROM pessoas ORDER BY id')
    expect(r.linhas.length).toBe(MAX_LINES)
    expect(r.cortadas).toBe(true)
    expect(r.linhas[0]).toEqual({ id: 1, nome: 'p1' })

    const c = await readingOnlyQuery(url, 'SELECT count(*)::int AS n FROM pessoas')
    expect(c.linhas).toEqual([{ n: 500 }])

    // escrita dentro de um CTE: o banco recusa (no SELECT de fora, e a transação é só de leitura)
    await expect(
      readingOnlyQuery(url, "WITH x AS (UPDATE pessoas SET nome = 'z' RETURNING id) SELECT * FROM x"),
    ).rejects.toThrow()
    await expect(readingOnlyQuery(url, "SELECT nextval('contador')")).rejects.toThrow()

    const still = await readingOnlyQuery(url, "SELECT count(*)::int AS n FROM pessoas WHERE nome = 'z'")
    expect(still.linhas).toEqual([{ n: 0 }])
  })

  test('timeout and an error without the password', async () => {
    await expect(readingOnlyQuery(url, 'SELECT pg_sleep(3)', { segundos: 1 })).rejects.toThrow(
      /cancel|timeout/i,
    )
    const withPassword = `postgres://broto:segredo-grande@localhost:${port}/nao_existe?host=${encodeURIComponent(dir)}`
    const error = await readingOnlyQuery(withPassword, 'SELECT 1').catch((e: Error) => e.message)
    expect(error).not.toContain('segredo-grande')
  })
})
