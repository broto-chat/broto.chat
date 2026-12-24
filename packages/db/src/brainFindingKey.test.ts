import { Database } from 'bun:sqlite'
import { expect, test } from 'bun:test'
import { migrationsForTest } from './migrationsForTest'
import { BRAIN_FINDING_KEY_MIGRATION } from './recentMigrations'

const MIGRATIONS = migrationsForTest()

test('the old brain finding is converted without leaving two open ones', () => {
  const sql = new Database(':memory:')
  for (const m of MIGRATIONS.slice(0, MIGRATIONS.indexOf(BRAIN_FINDING_KEY_MIGRATION))) sql.exec(m)
  sql.exec('PRAGMA foreign_keys = OFF')
  const add = sql.query(
    `INSERT INTO housekeeping (id, workspace_id, type, "key", reason, state, created_at, updated_at)
      VALUES (?, ?, 'brain', ?, 'm', 'open', 1, 1)`,
  )
  add.run('only-old', 'a', 'cerebro')
  add.run('old', 'b', 'cerebro')
  add.run('new', 'b', 'brain')

  sql.exec(BRAIN_FINDING_KEY_MIGRATION)

  expect(sql.query('SELECT id, "key" AS name, state FROM housekeeping ORDER BY id').all()).toEqual([
    { id: 'new', name: 'brain', state: 'open' },
    { id: 'old', name: 'cerebro', state: 'resolved' },
    { id: 'only-old', name: 'brain', state: 'open' },
  ])
})
