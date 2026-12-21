import { createHash } from 'node:crypto'
import { tr } from '../i18n'

export function confereSoma(bytes: Uint8Array, somas: string | null, nome: string) {
  if (!somas) throw new Error(tr('update.noSums'))
  const esperado = somas
    .split('\n')
    .map((x) => x.trim().split(/\s+/))
    .find((p) => (p[1] ?? '').replace(/^\*/, '') === nome)?.[0]
    ?.toLowerCase()
  const recebido = createHash('sha256').update(bytes).digest('hex')
  if (!esperado || esperado !== recebido) throw new Error(tr('update.badHash'))
}
