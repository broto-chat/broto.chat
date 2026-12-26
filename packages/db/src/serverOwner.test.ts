import { expect, setDefaultTimeout, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { temporaryFolder } from '@broto/types/temporary'
import { Db } from './index'
import { MIGRATIONS } from './migrations'
import { SERVER_OWNER_KEY, SERVER_OWNER_MIGRATION } from './serverOwnerMigration'

setDefaultTimeout(30_000)

test('an existing server records the owner of its oldest team, once', () => {
  const dir = temporaryFolder('broto-server-owner-db-')
  const path = join(dir, 'broto.db')
  const old = new Db(path)
  old.createPerson('invited@x.com', 'Invited', 'x')
  const owner = old.createPerson('owner@x.com', 'Owner', 'x')
  const late = old.createPerson('late@x.com', 'Late', 'x')
  const first = old.createWorkspace('First', owner.id)
  Bun.sleepSync(2)
  old.createWorkspace('Second', late.id)
  old.sql.query('DELETE FROM server_state WHERE key = ?').run(SERVER_OWNER_KEY)
  old.sql.exec('ALTER TABLE routines DROP COLUMN limited_to')
  old.sql.exec('ALTER TABLE routines DROP COLUMN stopped_at')
  old.sql.exec('ALTER TABLE watchers DROP COLUMN stopped_at')
  old.sql.exec('ALTER TABLE routines DROP COLUMN token_by')
  old.sql.exec('ALTER TABLE push_subscriptions DROP COLUMN session_hash')
  old.sql.exec('ALTER TABLE runs DROP COLUMN account_failure')
  old.sql.exec('DROP TABLE ai_account_windows')
  old.sql.exec('DROP TABLE departed_members')
  old.sql.exec('ALTER TABLE memories DROP COLUMN created_by')
  old.sql.exec('ALTER TABLE routines DROP COLUMN created_by')
  old.sql.exec(`PRAGMA user_version = ${MIGRATIONS.indexOf(SERVER_OWNER_MIGRATION)}`)
  old.close()

  const upgraded = new Db(path)
  expect(upgraded.serverOwnerId()).toBe(owner.id)
  upgraded.deleteWorkspace(first.id)
  upgraded.close()

  const reopened = new Db(path)
  expect(reopened.serverOwnerId()).toBe(owner.id)
  reopened.close()
  rmSync(dir, { recursive: true, force: true })
})
