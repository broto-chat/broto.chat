import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { LIVING_GESTURES, NOTCH_NOTICE_GESTURE } from '@broto/types'

export const PASTA_NOTCH_WEB = 'notch-web'

export function montaNotchWeb(raiz: string, destino: string): string {
  rmSync(destino, { recursive: true, force: true })
  mkdirSync(destino, { recursive: true })
  const web = join(raiz, 'apps', 'desktop', 'notch', 'web')
  for (const f of ['notch.html', 'notch.css', 'notch.js']) cpSync(join(web, f), join(destino, f))
  writeFileSync(join(destino, 'gestos.js'), gestosDoNotch())
  cpSync(join(raiz, 'packages', 'tokens', 'src', 'tokens.css'), join(destino, 'tokens.css'))
  const publico = join(raiz, 'apps', 'web', 'public')
  for (const f of ['broto-pet.js', 'chapeu3d.js', 'chapeus'])
    cpSync(join(publico, f), join(destino, f), { recursive: true })
  return destino
}

export const gestosDoNotch = () =>
  `globalThis.BROTO_GESTOS = ${JSON.stringify({ aviso: NOTCH_NOTICE_GESTURE, espera: LIVING_GESTURES.request.enquanto })}\n`

if (import.meta.main) {
  const destino = process.argv[2]
  if (!destino) throw new Error('usage: bun apps/desktop/scripts/notchWeb.ts <folder>')
  console.log(montaNotchWeb(join(import.meta.dir, '..', '..', '..'), destino))
}
