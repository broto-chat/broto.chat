import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import { register } from '../computer/computer'
import { config, save } from '../config/config'
import { tr } from '../i18n'
import { data, system } from './localServer'

export const copyFolder = () => join(app.getPath('userData'), 'copias')
const KEEP = 14

const nameOf = (d = new Date()) =>
  `broto-${d.toISOString().slice(0, 19).replace('T', '_').replaceAll(':', '-')}.db`

export function copies() {
  const p = copyFolder()
  if (!existsSync(p)) return []
  return readdirSync(p)
    .filter((n) => n.startsWith('broto-') && n.endsWith('.db'))
    .map((n) => ({
      nome: n,
      caminho: join(p, n),
      em: statSync(join(p, n)).mtimeMs,
      bytes: statSync(join(p, n)).size,
    }))
    .sort((a, b) => b.em - a.em)
}

export async function copyNow(reason: 'noite' | 'pedido' = 'pedido') {
  mkdirSync(copyFolder(), { recursive: true })
  const destination = join(copyFolder(), nameOf())
  await system('backup', { destino: destination })
  const other = config().copias.outraPasta
  if (other) {
    try {
      mkdirSync(other, { recursive: true })
      copyFileSync(destination, join(other, 'broto-ultima.db'))
    } catch (e) {
      register({
        tipo: 'erro',
        texto: tr('backup.log.copyFailed', { outra: other, erro: (e as Error).message }),
      })
    }
  }
  for (const old of copies().slice(KEEP)) rmSync(old.caminho, { force: true })
  save({ copias: { ...config().copias, ultima: Date.now() } })
  register({ tipo: 'copia', texto: reason === 'noite' ? tr('backup.log.nightly') : tr('backup.log.now') })
  return destination
}

export function restore(path: string) {
  if (!existsSync(path)) throw new Error(tr('backup.gone'))
  const database = join(data, 'broto.db')
  mkdirSync(copyFolder(), { recursive: true })
  if (existsSync(database)) renameSync(database, join(copyFolder(), `antes-de-restaurar-${nameOf()}`))
  for (const extra of ['-wal', '-shm']) rmSync(`${database}${extra}`, { force: true })
  copyFileSync(path, database)
  register({
    tipo: 'copia',
    texto: tr('backup.log.restored', { nome: path.split(/[\\/]/).pop() ?? path }),
  })
}

export function scheduleCopies(canCopy: () => boolean) {
  const check = () => {
    const c = config().copias
    if (!c.ligadas || !canCopy()) return
    const now = new Date()
    const today = new Date(now)
    today.setHours(c.hora, 0, 0, 0)
    if (now >= today && (c.ultima ?? 0) < today.getTime())
      copyNow('noite').catch((e) =>
        register({ tipo: 'erro', texto: tr('backup.log.nightlyFailed', { erro: (e as Error).message }) }),
      )
  }
  setTimeout(check, 60_000)
  return setInterval(check, 10 * 60_000)
}
