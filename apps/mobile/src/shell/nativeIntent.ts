import { currentPhonePath } from '@broto/types'

export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  return currentPhonePath(path)
}
