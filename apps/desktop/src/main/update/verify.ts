import { createHash } from 'node:crypto'
import { tr } from '../i18n'

export function checkSum(bytes: Uint8Array, sums: string | null, name: string) {
  if (!sums) throw new Error(tr('update.noSums'))
  const expected = sums
    .split('\n')
    .map((x) => x.trim().split(/\s+/))
    .find((p) => (p[1] ?? '').replace(/^\*/, '') === name)?.[0]
    ?.toLowerCase()
  const received = createHash('sha256').update(bytes).digest('hex')
  if (!expected || expected !== received) throw new Error(tr('update.badHash'))
}
