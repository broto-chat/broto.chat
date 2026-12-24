import { accessSync, constants } from 'node:fs'
import { dirname } from 'node:path'

export function canSwap(folder: string): boolean {
  try {
    accessSync(dirname(folder), constants.W_OK)
    accessSync(folder, constants.W_OK)
    return true
  } catch {
    return false
  }
}
