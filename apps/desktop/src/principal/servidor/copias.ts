import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import { registra } from '../computador/computador'
import { config, salva } from '../config/config'
import { tr } from '../i18n'
import { dados, sistema } from './servidorLocal'

export const pastaDasCopias = () => join(app.getPath('userData'), 'copias')
const MANTER = 14

const nomeDe = (d = new Date()) =>
  `broto-${d.toISOString().slice(0, 19).replace('T', '_').replaceAll(':', '-')}.db`

export function copias() {
  const p = pastaDasCopias()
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

export async function copiaAgora(motivo: 'noite' | 'pedido' = 'pedido') {
  mkdirSync(pastaDasCopias(), { recursive: true })
  const destino = join(pastaDasCopias(), nomeDe())
  await sistema('backup', { destino })
  const outra = config().copias.outraPasta
  if (outra) {
    try {
      mkdirSync(outra, { recursive: true })
      copyFileSync(destino, join(outra, 'broto-ultima.db'))
    } catch (e) {
      registra({ tipo: 'erro', texto: tr('backup.log.copyFailed', { outra, erro: (e as Error).message }) })
    }
  }
  for (const velha of copias().slice(MANTER)) rmSync(velha.caminho, { force: true })
  salva({ copias: { ...config().copias, ultima: Date.now() } })
  registra({ tipo: 'copia', texto: motivo === 'noite' ? tr('backup.log.nightly') : tr('backup.log.now') })
  return destino
}

export function restaura(caminho: string) {
  if (!existsSync(caminho)) throw new Error(tr('backup.gone'))
  const banco = join(dados, 'broto.db')
  mkdirSync(pastaDasCopias(), { recursive: true })
  if (existsSync(banco)) renameSync(banco, join(pastaDasCopias(), `antes-de-restaurar-${nomeDe()}`))
  for (const extra of ['-wal', '-shm']) rmSync(`${banco}${extra}`, { force: true })
  copyFileSync(caminho, banco)
  registra({
    tipo: 'copia',
    texto: tr('backup.log.restored', { nome: caminho.split(/[\\/]/).pop() ?? caminho }),
  })
}

export function agendaCopias(podeCopiar: () => boolean) {
  const confere = () => {
    const c = config().copias
    if (!c.ligadas || !podeCopiar()) return
    const agora = new Date()
    const hoje = new Date(agora)
    hoje.setHours(c.hora, 0, 0, 0)
    if (agora >= hoje && (c.ultima ?? 0) < hoje.getTime())
      copiaAgora('noite').catch((e) =>
        registra({ tipo: 'erro', texto: tr('backup.log.nightlyFailed', { erro: (e as Error).message }) }),
      )
  }
  setTimeout(confere, 60_000)
  return setInterval(confere, 10 * 60_000)
}
