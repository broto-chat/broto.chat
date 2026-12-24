import type { Database } from 'bun:sqlite'
import { MIGRATIONS } from './migrations'
import { LEFT_WITHOUT_NOTICE_MIGRATION } from './recentMigrations'
import { valueMigration } from './valueMigration'

const MOVED_GROUPS = ['agents', 'conversations', 'roles', 'models'] as const

const FIRST_AMBIGUOUS = MIGRATIONS.indexOf(LEFT_WITHOUT_NOTICE_MIGRATION) + 1
const SETTLED = FIRST_AMBIGUOUS + MOVED_GROUPS.length

export function repairMigrationOrder(sql: Database, version: number): number {
  if (version < FIRST_AMBIGUOUS || version >= SETTLED) return version
  sql.transaction(() => {
    const columns = sql.query('PRAGMA table_info(machines)').all() as { name: string }[]
    if (!columns.some((c) => c.name === 'left_without_notice')) sql.exec(LEFT_WITHOUT_NOTICE_MIGRATION)
    for (const group of MOVED_GROUPS) sql.exec(valueMigration(group, 'ida'))
    sql.exec(`PRAGMA user_version = ${SETTLED}`)
  })()
  return SETTLED
}
