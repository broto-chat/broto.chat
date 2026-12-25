import { mkdirSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export const temporaryFolder = (prefix = 'broto-') => {
  const base = tmpdir()
  mkdirSync(base, { recursive: true, mode: 0o700 })
  return mkdtempSync(join(base, prefix))
}
