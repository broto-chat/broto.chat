import { copyFileSync, existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const DATABASE = 'broto.db'
const FILES = [DATABASE, `${DATABASE}-wal`, `${DATABASE}-shm`]

export const hasDatabase = (data: string) => existsSync(join(data, DATABASE))

export function takeSnapshot(data: string, snapshot: string): boolean {
  rmSync(snapshot, { recursive: true, force: true })
  if (!hasDatabase(data)) return false
  const partial = `${snapshot}.partial`
  rmSync(partial, { recursive: true, force: true })
  mkdirSync(partial, { recursive: true })
  for (const file of FILES)
    if (existsSync(join(data, file))) copyFileSync(join(data, file), join(partial, file))
  renameSync(partial, snapshot)
  return true
}

export function canRollBack(data: string, snapshot: string | undefined): boolean {
  return snapshot ? existsSync(join(snapshot, DATABASE)) : !hasDatabase(data)
}

export function restoreSnapshot(data: string, snapshot: string, kept: string, copy = copyFileSync) {
  if (!existsSync(join(snapshot, DATABASE))) throw new Error(`no database in ${snapshot}`)
  mkdirSync(data, { recursive: true })
  mkdirSync(join(kept, '..'), { recursive: true })
  const staged = join(data, 'restoring')
  rmSync(staged, { recursive: true, force: true })
  mkdirSync(staged)
  try {
    for (const file of FILES)
      if (existsSync(join(snapshot, file))) copy(join(snapshot, file), join(staged, file))
    for (const file of FILES) {
      const current = join(data, file)
      if (existsSync(current)) renameSync(current, `${kept}${file.slice(DATABASE.length)}`)
    }
    for (const file of FILES)
      if (existsSync(join(staged, file))) renameSync(join(staged, file), join(data, file))
  } finally {
    rmSync(staged, { recursive: true, force: true })
  }
}
