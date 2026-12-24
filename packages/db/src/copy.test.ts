import { Database } from 'bun:sqlite'
import { expect, setDefaultTimeout, test } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { temporaryFolder } from '@broto/types/temporary'
import { Db } from './index'

setDefaultTimeout(30_000)

// the VPS nightly copy runs a binary that may be newer than the running server (#456):
// it must not migrate or create the source database.

test('copiaDe does not migrate or change an old-version source', () => {
  const folder = temporaryFolder('broto-copiade-')
  const origin = join(folder, 'broto.db')
  const old = new Database(origin, { create: true })
  old.exec("CREATE TABLE t (x TEXT); INSERT INTO t VALUES ('oi'); PRAGMA user_version = 1;")
  old.close()
  const before = readFileSync(origin)

  const destination = join(folder, 'copia.db')
  Db.copyOf(origin, destination)

  expect(readFileSync(origin).equals(before)).toBe(true)
  const o = new Database(origin, { readonly: true })
  expect((o.query('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(1)
  o.close()
  const c = new Database(destination, { readonly: true })
  expect((c.query('SELECT x FROM t').get() as { x: string }).x).toBe('oi')
  expect((c.query('PRAGMA user_version').get() as { user_version: number }).user_version).toBe(1)
  c.close()
})

test('copiaDe fails without the source and does not create an empty database', () => {
  const folder = temporaryFolder('broto-copiade-')
  const origin = join(folder, 'broto.db')
  expect(() => Db.copyOf(origin, join(folder, 'copia.db'))).toThrow('database not found')
  expect(existsSync(origin)).toBe(false)
  expect(existsSync(join(folder, 'copia.db'))).toBe(false)
})

test('the night copy is recorded in the server state, without migrating the database', () => {
  const folder = temporaryFolder('broto-copiade-')
  const file = join(folder, 'broto.db')
  const b = new Db(file)
  const version = (b as unknown as { sql: Database }).sql.query('PRAGMA user_version').get()
  b.close()
  expect(Db.setStateInFile(file, 'copia', { em: 123, destino: '/copias/a.db' }, 123)).toBe(true)
  const after = new Db(file)
  expect(after.serverState('copia')?.valor).toEqual({ em: 123, destino: '/copias/a.db' })
  expect((after as unknown as { sql: Database }).sql.query('PRAGMA user_version').get()).toEqual(version)
  // old database, without the table: nothing changes
  const old = join(folder, 'velho.db')
  const v = new Database(old, { create: true })
  v.exec('PRAGMA user_version = 1;')
  v.close()
  expect(Db.setStateInFile(old, 'copia', { em: 1, destino: 'x' })).toBe(false)
})
