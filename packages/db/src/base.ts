import { Database } from 'bun:sqlite'
import { chmodSync, existsSync } from 'node:fs'
import { ENGLISH_SCHEMA } from './englishSchema'
import { type Line, s, triggerHash } from './lines'
import { repairMigrationOrder } from './migrationRepair'
import { MIGRATIONS } from './migrations'
import { ENGLISH_NAME_MIGRATION } from './nameMigration'

export const ENGLISH_SCHEMA_VERSION = MIGRATIONS.indexOf(ENGLISH_NAME_MIGRATION) + 1

export class NewerDatabaseError extends Error {
  constructor(found: number, known: number) {
    super(
      `This database was created by a newer broto.chat (schema ${found}, this version knows ${known}). ` +
        'Install the newer version again, or stop the server and restore the copy made before the update: ' +
        'see docs/migracoes.md.',
    )
    this.name = 'NewerDatabaseError'
  }
}

const readVersion = (sql: Database) =>
  (sql.query('PRAGMA user_version').get() as { user_version: number }).user_version

export class BaseDatabase {
  readonly sql: Database

  constructor(path = ':memory:') {
    this.sql = new Database(path, { create: true, strict: true })
    const found = readVersion(this.sql)
    if (found > MIGRATIONS.length) {
      this.sql.close()
      throw new NewerDatabaseError(found, MIGRATIONS.length)
    }
    this.sql.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
    this.migrate()
    this.saveTriggerTokens()
    if (path !== ':memory:' && !path.startsWith('file:')) {
      for (const suffix of ['', '-wal', '-shm']) {
        if (existsSync(path + suffix)) chmodSync(path + suffix, 0o600)
      }
    }
  }

  private migrate() {
    let version = readVersion(this.sql)
    if (version === 0) {
      this.sql.transaction(() => {
        this.sql.exec(ENGLISH_SCHEMA)
        this.sql.exec(`PRAGMA user_version = ${ENGLISH_SCHEMA_VERSION}`)
      })()
      version = ENGLISH_SCHEMA_VERSION
    }
    version = repairMigrationOrder(this.sql, version)
    for (let i = version; i < MIGRATIONS.length; i++) {
      this.sql.transaction(() => {
        this.sql.exec(MIGRATIONS[i] as string)
        this.sql.exec(`PRAGMA user_version = ${i + 1}`)
      })()
    }
  }

  private saveTriggerTokens() {
    const old = this.all('SELECT id, token FROM routines WHERE token IS NOT NULL')
    if (old.length === 0) return
    this.sql.transaction(() => {
      for (const l of old)
        this.exec(
          'UPDATE routines SET token_hash = ?, token = NULL WHERE id = ?',
          triggerHash(s(l.token)),
          s(l.id),
        )
    })()
  }

  protected um(q: string, ...p: unknown[]) {
    return this.sql.query(q).get(...(p as never[])) as Line | null
  }
  protected all(q: string, ...p: unknown[]) {
    return this.sql.query(q).all(...(p as never[])) as Line[]
  }
  protected exec(q: string, ...p: unknown[]) {
    return this.sql.query(q).run(...(p as never[]))
  }

  close() {
    this.sql.close()
  }

  static copyOf(origin: string, destination: string) {
    if (!existsSync(origin)) throw new Error(`database not found: ${origin}`)
    const sql = new Database(origin, { readonly: true })
    try {
      sql.run(`VACUUM INTO '${destination.replaceAll("'", "''")}'`)
    } finally {
      sql.close()
    }
  }

  static setStateInFile(file: string, key: string, value: unknown, inIn = Date.now()) {
    const sql = new Database(file)
    try {
      sql.exec('PRAGMA busy_timeout = 5000')
      const has = sql
        .query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'server_state'")
        .get()
      if (!has) return false
      sql
        .query(
          `INSERT INTO server_state (key, value, updated_at) VALUES (?, ?, ?)
           ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        )
        .run(key, JSON.stringify(value), inIn)
      return true
    } finally {
      sql.close()
    }
  }
}
