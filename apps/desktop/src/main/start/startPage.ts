import { fileURLToPath } from 'node:url'

export function isStartPage(url: string, path: string) {
  if (!url.startsWith('file:')) return false
  try {
    return fileURLToPath(url) === path
  } catch {
    return false
  }
}
