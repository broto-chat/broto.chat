import { realpathSync } from 'node:fs'
import { resolve } from 'node:path'

function normalize(path: string): string {
  const absoluto = resolve(path)
  try {
    return realpathSync(absoluto)
  } catch {
    return absoluto
  }
}

export function allowedFolder(path: unknown, allowed: string[]): string | null {
  if (typeof path !== 'string' || !path || path.includes('\0')) return null
  const request = normalize(path)
  for (const folder of allowed) if (normalize(folder) === request) return folder
  return null
}
