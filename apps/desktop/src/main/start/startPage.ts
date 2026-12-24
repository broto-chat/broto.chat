import { fileURLToPath } from 'node:url'

export function ehPaginaDoInicio(url: string, caminho: string) {
  if (!url.startsWith('file:')) return false
  try {
    return fileURLToPath(url) === caminho
  } catch {
    return false
  }
}
