import { cpSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'

export const WEB_NOTCH_FOLDER = 'notch-web'

export function buildNotchWeb(root: string, destination: string): string {
  rmSync(destination, { recursive: true, force: true })
  mkdirSync(destination, { recursive: true })
  const web = join(root, 'apps', 'desktop', 'notch', 'web')
  for (const f of ['notch.html', 'notch.css', 'notch.js']) cpSync(join(web, f), join(destination, f))
  cpSync(join(root, 'packages', 'tokens', 'src', 'tokens.css'), join(destination, 'tokens.css'))
  const open = join(root, 'apps', 'web', 'public')
  for (const f of ['broto-pet.js', 'chapeu3d.js', 'chapeus'])
    cpSync(join(open, f), join(destination, f), { recursive: true })
  return destination
}

if (import.meta.main) {
  const destination = process.argv[2]
  if (!destination) throw new Error('usage: bun apps/desktop/scripts/notchWeb.ts <folder>')
  console.log(buildNotchWeb(join(import.meta.dir, '..', '..', '..'), destination))
}
