import { accessSync, constants } from 'node:fs'
import { dirname } from 'node:path'

export function podeSeTrocar(pasta: string): boolean {
  try {
    accessSync(dirname(pasta), constants.W_OK)
    accessSync(pasta, constants.W_OK)
    return true
  } catch {
    return false
  }
}
