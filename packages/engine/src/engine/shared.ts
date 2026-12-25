import { existsSync, lstatSync, mkdirSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'

export function enableShared(common: string, folder: string) {
  try {
    mkdirSync(common, { recursive: true })
    const link = join(folder, 'compartilhada')
    if (existsSync(link) || lstatOr(link)) return
    symlinkSync(common, link, process.platform === 'win32' ? 'junction' : 'dir')
  } catch {}
}

const lstatOr = (p: string) => {
  try {
    return lstatSync(p)
  } catch {
    return null
  }
}
