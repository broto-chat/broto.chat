/**
 * Consulta só de leitura: as conferências do SQL, sem banco, e uma rodada contra um Postgres de
 * verdade quando os binários existem na máquina (initdb numa pasta temporária, só por socket local).
 */

import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import {
  confereConsulta,
  consultaSoLeitura,
  enderecoDoBanco,
  formataLinhas,
  MAX_LINHAS,
  soOCodigo,
} from './bancoLeitura'

const motivo = (sql: string) => {
  const c = confereConsulta(sql)
  return c.ok ? 'ok' : c.motivo
}

describe('SQL check', () => {
  test('accepts read, with or without ; at the end, comment and text with ;', () => {
    expect(motivo('SELECT 1;')).toBe('ok')
    expect(motivo("select * from t where nome = 'a;b' -- fim; aqui\n")).toBe('ok')
    expect(motivo('/* nota; */ WITH x AS (SELECT 1) SELECT * FROM x')).toBe('ok')
    expect(motivo('EXPLAIN SELECT * FROM t')).toBe('ok')
    expect(motivo('(SELECT 1) UNION (SELECT 2)')).toBe('ok')
    expect(motivo('select $$a;b$$, $tag$x;y$tag$')).toBe('ok')
  })

  test('refuses write, two statements and functions with side effects', () => {
    expect(motivo('DELETE FROM t')).toContain('read-only queries only')
    expect(motivo('SELECT 1; DROP TABLE t')).toContain('one statement at a time')
    expect(motivo('SELECT 1; -- x\nUPDATE t SET a = 1')).toContain('one statement at a time')
    expect(motivo('SELECT pg_terminate_backend(123)')).toContain('pg_terminate_backend')
    expect(motivo("SELECT set_config('transaction_read_only', 'off', true)")).toContain('set_config')
    expect(motivo('SELECT * INTO nova FROM t')).toContain('INTO')
    expect(motivo('SET transaction_read_only = off')).toContain('read-only queries only')
    expect(motivo("SELECT 'sem fim")).toContain('sem fim')
    expect(motivo('   ')).toContain('empty')
  })

  test('refuses a forbidden function with a quoted name or unicode escape', () => {
    for (const q of [
      'select "pg_read_file"(\'/etc/passwd\')',
      "select pg_catalog.\"set_config\"('a', 'b', false)",
      'select U&"pg_read_file"(\'/etc/passwd\')',
      'select u&"\\0070g_read_file"(\'/etc/passwd\')',
    ])
      expect(confereConsulta(q).ok).toBe(false)
    expect(confereConsulta('select "pg_read_file" from t').ok).toBe(true)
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
      expect(confereConsulta(q).ok).toBe(false)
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
      expect(confereConsulta(q).ok).toBe(true)
  })

  test('soOCodigo hides the content of strings and comments', () => {
    expect(soOCodigo('select \'drop; table\' /* ; */ from "a;b"')).toBe('select \'\'   from "x"')
  })

  test('address: postgres only', () => {
    expect(enderecoDoBanco('postgres://u:s@db.interno:5432/app').hostname).toBe('db.interno')
    expect(() => enderecoDoBanco('mysql://u:s@h/db')).toThrow('Postgres databases only')
    expect(() => enderecoDoBanco('não é endereço')).toThrow('is not a database address')
  })

  test('formats with tab, NULL, date and cut', () => {
    const t = formataLinhas(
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
    expect(formataLinhas([], false)).toBe('No rows.')
  })
})

const BIN = '/usr/lib/postgresql/16/bin'
const temPostgres =
  existsSync(join(BIN, 'postgres')) && existsSync(join(BIN, 'initdb')) && process.getuid?.() !== 0

describe.skipIf(!temPostgres)('contra um Postgres de verdade', () => {
  const dir = pastaTemporaria('broto-pg-')
  let proc: ReturnType<typeof Bun.spawn> | null = null
  const porta = 54_000 + Math.floor(Math.random() * 1000)
  const url = `postgres://broto@localhost:${porta}/postgres?host=${encodeURIComponent(dir)}`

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
        String(porta),
        '-c',
        'listen_addresses=',
      ],
      { stdout: 'ignore', stderr: 'ignore' },
    )
    for (let i = 0; i < 50 && !existsSync(join(dir, `.s.PGSQL.${porta}`)); i++) await Bun.sleep(100)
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
    const r = await consultaSoLeitura(url, 'SELECT id, nome FROM pessoas ORDER BY id')
    expect(r.linhas.length).toBe(MAX_LINHAS)
    expect(r.cortadas).toBe(true)
    expect(r.linhas[0]).toEqual({ id: 1, nome: 'p1' })

    const c = await consultaSoLeitura(url, 'SELECT count(*)::int AS n FROM pessoas')
    expect(c.linhas).toEqual([{ n: 500 }])

    // escrita dentro de um CTE: o banco recusa (no SELECT de fora, e a transação é só de leitura)
    await expect(
      consultaSoLeitura(url, "WITH x AS (UPDATE pessoas SET nome = 'z' RETURNING id) SELECT * FROM x"),
    ).rejects.toThrow()
    await expect(consultaSoLeitura(url, "SELECT nextval('contador')")).rejects.toThrow()

    const ainda = await consultaSoLeitura(url, "SELECT count(*)::int AS n FROM pessoas WHERE nome = 'z'")
    expect(ainda.linhas).toEqual([{ n: 0 }])
  })

  test('timeout and an error without the password', async () => {
    await expect(consultaSoLeitura(url, 'SELECT pg_sleep(3)', { segundos: 1 })).rejects.toThrow(
      /cancel|timeout/i,
    )
    const comSenha = `postgres://broto:segredo-grande@localhost:${porta}/nao_existe?host=${encodeURIComponent(dir)}`
    const erro = await consultaSoLeitura(comSenha, 'SELECT 1').catch((e: Error) => e.message)
    expect(erro).not.toContain('segredo-grande')
  })
})
