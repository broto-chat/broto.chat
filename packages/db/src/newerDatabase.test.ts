import { Database } from 'bun:sqlite'
import { expect, setDefaultTimeout, test } from 'bun:test'
import { join } from 'node:path'
import { temporaryFolder } from '@broto/types/temporary'
import { NewerDatabaseError } from './base'
import { Db } from './index'
import { MIGRATIONS } from './migrations'

setDefaultTimeout(30_000)

test('a database from a newer version is refused and left untouched', () => {
  const file = join(temporaryFolder('broto-newer-'), 'broto.db')
  new Db(file).close()
  const newer = MIGRATIONS.length + 1
  const sql = new Database(file)
  sql.exec(`PRAGMA user_version = ${newer}`)
  sql.close()
  expect(() => new Db(file)).toThrow(NewerDatabaseError)
  expect(() => new Db(file)).toThrow('restore the copy made before the update')
  const after = new Database(file, { readonly: true })
  expect(after.query('PRAGMA user_version').get()).toEqual({ user_version: newer })
  after.close()
})
