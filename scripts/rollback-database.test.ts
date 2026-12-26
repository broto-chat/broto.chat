import { Database } from 'bun:sqlite'
import { expect, setDefaultTimeout, test } from 'bun:test'
import { existsSync, mkdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { canRollBack, restoreSnapshot, takeSnapshot } from '../apps/desktop/src/main/update/databaseSnapshot'
import { MIGRATIONS } from '../packages/db/src/migrations'
import { valueMigration } from '../packages/db/src/valueMigration'
import { temporaryFolder } from '../packages/types/src/temporary'

setDefaultTimeout(30_000)

const PREVIOUS = MIGRATIONS.indexOf(valueMigration('access', 'ida'))

const read = (file: string) => {
  const sql = new Database(file)
  try {
    return {
      version: sql.query('PRAGMA user_version').get(),
      agent: sql.query("SELECT access FROM agents WHERE id = 'a1'").get(),
      scope: sql
        .query('SELECT group_name, access, previous FROM conversation_scope ORDER BY group_name')
        .all(),
    }
  } finally {
    sql.close()
  }
}

const migrate = (sql: Database, from: number, to: number) => {
  for (let i = from; i < to; i++) sql.exec(MIGRATIONS[i] as string)
  sql.exec(`PRAGMA user_version = ${to}`)
}

test('going back to the previous version brings the database back as it was', () => {
  const root = temporaryFolder('rollback-')
  const data = join(root, 'data')
  const snapshot = join(root, 'snapshot')
  const file = join(data, 'broto.db')
  try {
    expect(takeSnapshot(data, snapshot)).toBe(false)
    expect(canRollBack(data, undefined)).toBe(true)
    mkdirSync(data, { recursive: true })
    const old = new Database(file)
    old.exec('PRAGMA journal_mode = WAL')
    migrate(old, 0, PREVIOUS)
    old.exec(`
      INSERT INTO workspaces (id, name, created_at) VALUES ('w1', 'Estudio', 1);
      INSERT INTO agents (id, workspace_id, name, provider, model, state_since, created_at, access)
        VALUES ('a1', 'w1', 'Lia', 'demo', 'demo', 1, 1, '{"cofre":"nenhum","web":"ler"}');
      INSERT INTO conversations (id, workspace_id, type, name, created_at) VALUES ('c1', 'w1', 'channel', 'geral', 1);
      INSERT INTO conversation_scope (conversation_id, agent_id, group_name, access, previous, created_at) VALUES
        ('c1', 'a1', 'arquivos', 'ler', 'escrever', 1),
        ('c1', 'a1', 'web', 'nenhum', NULL, 1);
    `)
    old.close()
    const before = read(file)

    expect(canRollBack(data, undefined)).toBe(false)
    expect(takeSnapshot(data, snapshot)).toBe(true)

    const fresh = new Database(file)
    migrate(fresh, PREVIOUS, MIGRATIONS.length)
    fresh.close()
    expect(read(file).agent).toEqual({ access: '{"cofre":"none","web":"read"}' })

    expect(canRollBack(data, snapshot)).toBe(true)
    const kept = join(root, 'copies', 'kept.db')
    restoreSnapshot(data, snapshot, kept)
    expect(read(file)).toEqual(before)
    expect(existsSync(kept)).toBe(true)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('without the copy of an existing database there is no way back', () => {
  expect(() =>
    restoreSnapshot(tmpdir(), join(tmpdir(), 'missing-snapshot'), join(tmpdir(), 'kept.db')),
  ).toThrow()
})
