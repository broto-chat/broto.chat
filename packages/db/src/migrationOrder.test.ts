import { Database } from 'bun:sqlite'
import { expect, setDefaultTimeout, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { temporaryFolder } from '@broto/types/temporary'
import order from '../migration-order.json'
import { Db } from './index'
import { MIGRATIONS } from './migrations'
import { ENGLISH_NAME_MIGRATION } from './nameMigration'
import { LEFT_WITHOUT_NOTICE_MIGRATION } from './recentMigrations'
import { valueMigration } from './valueMigration'

// these climb whole migration lists on a file: past the 5 s default on a loaded runner
setDefaultTimeout(30_000)

const V0_2_37 = MIGRATIONS.slice(0, MIGRATIONS.indexOf(ENGLISH_NAME_MIGRATION))
const BEFORE_COLUMN = MIGRATIONS.slice(0, MIGRATIONS.indexOf(LEFT_WITHOUT_NOTICE_MIGRATION))
const withGroups = (...groups: string[]) => [
  ...BEFORE_COLUMN,
  ...groups.map((g) => valueMigration(g, 'ida')),
  LEFT_WITHOUT_NOTICE_MIGRATION,
]

const LISTS: [string, string[]][] = [
  ['v0.2.37', V0_2_37],
  ['main before the column', BEFORE_COLUMN],
  ['v0.2.38 draft', withGroups()],
  ['main at #974', withGroups('agents')],
  ['main at #1001', withGroups('agents', 'conversations')],
  ['main at #1002', withGroups('agents', 'conversations', 'roles')],
  ['main at #1003', withGroups('agents', 'conversations', 'roles', 'models')],
]
const DRAFT = withGroups()
const OLD_MAIN = withGroups('agents', 'conversations', 'roles', 'models')

const versionOf = (sql: Database) =>
  (sql.query('PRAGMA user_version').get() as { user_version: number }).user_version

const climb = (sql: Database, list: string[]) => {
  for (let i = versionOf(sql); i < list.length; i++) {
    sql.transaction(() => {
      sql.exec(list[i] as string)
      sql.exec(`PRAGMA user_version = ${i + 1}`)
    })()
  }
}

const climbUntilItFails = (sql: Database, list: string[]) => {
  try {
    climb(sql, list)
  } catch (e) {
    expect(String(e)).toContain('duplicate column name: left_without_notice')
  }
}

const seed = (sql: Database) =>
  sql.exec(`
    INSERT INTO pessoas (id, email, nome, senha_hash, criado_em) VALUES
      ('p1', 'ana@exemplo.com', 'Ana', 'h1', 1), ('p2', 'beto@exemplo.com', 'Beto', 'h2', 1);
    INSERT INTO workspaces (id, nome, criado_em) VALUES ('w1', 'Estudio', 1);
    INSERT INTO membros (workspace_id, pessoa_id, cargo, criado_em) VALUES
      ('w1', 'p1', 'dono', 1), ('w1', 'p2', 'membro', 1);
    INSERT INTO agentes (id, workspace_id, nome, provedor, modelo, esforco, estado, politica_troca, estado_desde, criado_em) VALUES
      ('a1', 'w1', 'Lia', 'demo', 'padrão', 'alto', 'dormindo', 'nunca', 1, 1),
      ('a2', 'w1', 'Tutu', 'demo', 'demo', 'baixo', 'falhou', 'automatico', 1, 1);
    INSERT INTO agentes (id, workspace_id, nome, provedor, modelo, estado_desde, criado_em) VALUES
      ('a3', 'w1', 'Nino', 'demo', 'demo', 1, 1);
    INSERT INTO conversas (id, workspace_id, tipo, nome, criado_em) VALUES
      ('c1', 'w1', 'canal', 'geral', 1), ('c2', 'w1', 'direta', 'Lia', 1);
    INSERT INTO participantes (conversa_id, tipo, ref_id) VALUES
      ('c1', 'pessoa', 'p1'), ('c1', 'agente', 'a1');
    INSERT INTO mensagens (id, conversa_id, autor_tipo, autor_id, texto, criado_em) VALUES
      ('m1', 'c1', 'pessoa', 'p1', 'oi pessoa', 1), ('m2', 'c1', 'agente', 'a1', 'dono', 2),
      ('m3', 'c1', 'sistema', NULL, 'padrão', 3);
    INSERT INTO maquinas (id, workspace_id, nome, tipo, estado, token_hash, criado_em) VALUES
      ('q1', 'w1', 'Mac', 'conectada', 'ligada', 't1', 1);
  `)

type Column = { name: string; type: string; notnull: number; dflt_value: unknown; pk: number }

const snapshot = (sql: Database) => {
  const tables = (
    sql.query("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all() as { name: string }[]
  )
    .map((t) => t.name)
    .filter((t) => !t.startsWith('sqlite_') && !/_search/.test(t))
  return {
    rows: Object.fromEntries(tables.map((t) => [t, sql.query(`SELECT * FROM ${t} ORDER BY rowid`).all()])),
    columns: Object.fromEntries(
      tables.map((t) => [
        t,
        (sql.query(`PRAGMA table_info(${t})`).all() as Column[])
          .map((c) => `${c.name} ${c.type} ${c.notnull} ${c.dflt_value} ${c.pk}`)
          .sort(),
      ]),
    ),
    indexes: sql.query("SELECT name, sql FROM sqlite_master WHERE type = 'index' ORDER BY name").all(),
  }
}

const EXPECTED = (() => {
  const sql = new Database(':memory:', { strict: true })
  sql.exec('PRAGMA foreign_keys = ON')
  climb(sql, V0_2_37)
  seed(sql)
  climb(sql, MIGRATIONS)
  const result = snapshot(sql)
  sql.close()
  return result
})()

const opensComplete = (stop: (sql: Database) => void, check?: (sql: Database) => void) => {
  const folder = temporaryFolder('broto-order-')
  try {
    const path = join(folder, 'broto.db')
    const old = new Database(path, { create: true, strict: true })
    old.exec('PRAGMA foreign_keys = ON; PRAGMA synchronous = OFF')
    climb(old, V0_2_37)
    seed(old)
    stop(old)
    old.close()

    for (const time of ['first', 'second']) {
      const db = new Db(path)
      try {
        expect(versionOf(db.sql), `${time} opening`).toBe(MIGRATIONS.length)
        if (check) check(db.sql)
        else expect(snapshot(db.sql), `${time} opening`).toEqual(EXPECTED)
        expect(db.sql.query('PRAGMA foreign_key_check').all()).toEqual([])
      } finally {
        db.close()
      }
    }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

test('the lists rebuilt here have the length each version left in the database', () => {
  expect(LISTS.map(([, list]) => list.length)).toEqual([73, 83, 84, 85, 86, 87, 88])
})

test('the order before the fix breaks a v0.2.38 draft database and skips the agents', () => {
  const sql = new Database(':memory:', { strict: true })
  climb(sql, V0_2_37)
  seed(sql)
  climb(sql, DRAFT)
  expect(() => climb(sql, OLD_MAIN)).toThrow('duplicate column name: left_without_notice')
  expect(versionOf(sql)).toBe(87)
  expect(sql.query("SELECT state FROM agents WHERE id = 'a1'").get()).toEqual({ state: 'dormindo' })
  sql.close()
})

for (const [name, list] of LISTS) {
  test(`a database stopped at ${name} opens with everything converted, and reopening changes nothing`, () => {
    opensComplete((sql) => climb(sql, list))
  })
}

for (const [i, [from, first]] of LISTS.entries()) {
  for (const [to, second] of LISTS.slice(i + 1)) {
    test(`a database that went from ${from} to ${to}, even if that failed, opens complete`, () => {
      opensComplete((sql) => {
        climb(sql, first)
        climbUntilItFails(sql, second)
      })
    })
  }
}

for (let version = BEFORE_COLUMN.length + 1; version < OLD_MAIN.length; version++) {
  test(`a database interrupted at version ${version} of the old main opens complete`, () => {
    opensComplete((sql) => climb(sql, OLD_MAIN.slice(0, version)))
  })
  test(`a database interrupted at version ${version} of the new order opens complete`, () => {
    opensComplete((sql) => climb(sql, MIGRATIONS.slice(0, version)))
  })
}

const AGENTS = 'SELECT id, state, effort, switch_policy, model FROM agents ORDER BY id'

test('the agents end with the English values and the defaults of a new agent', () => {
  opensComplete(
    (sql) => climb(sql, DRAFT),
    (sql) =>
      expect(sql.query(AGENTS).all()).toEqual([
        { id: 'a1', state: 'sleeping', effort: 'high', switch_policy: 'never', model: 'default' },
        { id: 'a2', state: 'failed', effort: 'low', switch_policy: 'automatic', model: 'demo' },
        { id: 'a3', state: 'idle', effort: 'medium', switch_policy: 'ask', model: 'demo' },
      ]),
  )
})

test('what the draft already wrote in left_without_notice is kept', () => {
  opensComplete(
    (sql) => {
      climb(sql, DRAFT)
      sql.exec("UPDATE machines SET left_without_notice = 1 WHERE id = 'q1'")
    },
    (sql) =>
      expect(sql.query("SELECT left_without_notice FROM machines WHERE id = 'q1'").get()).toEqual({
        left_without_notice: 1,
      }),
  )
})

test('no migration is changed, moved, removed or inserted in the middle of the list', () => {
  const current = MIGRATIONS.map((sql) => createHash('sha256').update(sql).digest('hex').slice(0, 16))
  const moved = order.findIndex((fingerprint, i) => current[i] !== fingerprint)
  expect(
    moved,
    `migration ${moved + 1} changed or moved: a new one goes at the end, and the lines of migration-order.json stay`,
  ).toBe(-1)
  expect(
    current.slice(order.length),
    'new migration at the end: append its fingerprint to packages/db/migration-order.json',
  ).toEqual([])
})
