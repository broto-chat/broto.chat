import { setDefaultTimeout } from 'bun:test'
import { MIGRATIONS } from './migrations'

export function migrationsForTest() {
  setDefaultTimeout(30_000)
  return MIGRATIONS
}
