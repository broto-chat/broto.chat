import {
  accessSync,
  chmodSync,
  chownSync,
  constants,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join } from 'node:path'
import { Db } from '@broto/db'
import { createCipher } from './cipher'

export type RotationReport = {
  copia: string
  cofre: number
  segredos: number
  doisFatores: number
  guardadoEm: string
}

export class RotationError extends Error {}

const MIN_CHARACTERS = 32
const WAIT_FOR_OTHER_WRITER_MS = 300

export function generateSecret() {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')
}

type Line = { chave: string; valor: string }

function readEncryptedValues(db: Db) {
  const q = (sql: string) => db.sql.query(sql).all() as Array<Record<string, string>>
  return {
    cofre: q('SELECT id AS a, value AS v FROM vault ORDER BY id'),
    segredos: q('SELECT workspace_id AS a, name AS b, value AS v FROM secrets ORDER BY workspace_id, name'),
    pessoas: q("SELECT id AS a, totp AS v FROM people WHERE totp IS NOT NULL AND totp != '' ORDER BY id"),
  }
}

function recordSecretIn(file: string, value: string, as?: { mode: number; uid: number; gid: number }) {
  mkdirSync(dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  try {
    writeFileSync(tmp, `${value}\n`, { mode: 0o600 })
    chmodSync(tmp, as?.mode ?? 0o600)
    if (as && process.getuid?.() === 0) chownSync(tmp, as.uid, as.gid)
    renameSync(tmp, file)
  } finally {
    rmSync(tmp, { force: true })
  }
}

const SECRET_LINE = /^(\s*(?:export\s+)?BROTO_SECRET\s*=).*$/

function checkCanRecordEnvironment(file: string, oldSecret: string) {
  const text = readFileSync(file, 'utf8')
  const found = text.split('\n').some((l) => SECRET_LINE.test(l))
  if (!found && text.includes(oldSecret))
    throw new RotationError(
      'The current secret appears in the environment file outside a BROTO_SECRET= line. Nothing was changed.',
    )
  try {
    accessSync(file, constants.R_OK | constants.W_OK)
    accessSync(dirname(file), constants.W_OK)
    const tmp = `${file}.tmp`
    writeFileSync(tmp, '', { mode: 0o600 })
    rmSync(tmp, { force: true })
  } catch {
    throw new RotationError(`Cannot write to ${file} (or its folder). Nothing was changed.`)
  }
}

function recordInEnvironment(file: string, value: string) {
  const old = readFileSync(file, 'utf8')
  const st = statSync(file)
  let found = false
  const lines = old.split('\n').map((l) => {
    const m = SECRET_LINE.exec(l)
    if (!m) return l
    found = true
    return `${m[1]}${value}`
  })
  if (!found) lines.push(`BROTO_SECRET=${value}`)
  recordSecretIn(file, lines.join('\n').replace(/\n$/, ''), {
    mode: st.mode & 0o777,
    uid: st.uid,
    gid: st.gid,
  })
}

export async function rotateSecret(o: {
  dataDir: string
  segredoAntigo: string
  segredoNovo: string
  ambiente?: string
  agora?: () => Date
}): Promise<RotationReport> {
  if (o.segredoNovo.length < MIN_CHARACTERS)
    throw new RotationError(`The new secret must have at least ${MIN_CHARACTERS} characters.`)
  if (o.segredoNovo === o.segredoAntigo)
    throw new RotationError('The new secret is the same as the current one.')
  const databaseFile = join(o.dataDir, 'broto.db')
  if (!existsSync(databaseFile)) throw new RotationError(`Database not found in ${o.dataDir}.`)
  if (o.ambiente && !existsSync(o.ambiente))
    throw new RotationError(`Environment file not found: ${o.ambiente}`)
  if (o.ambiente) checkCanRecordEnvironment(o.ambiente, o.segredoAntigo)

  const old = await createCipher(o.segredoAntigo)
  const fresh = await createCipher(o.segredoNovo)
  const db = new Db(databaseFile)
  db.sql.exec(`PRAGMA busy_timeout = ${WAIT_FOR_OTHER_WRITER_MS}`)
  const reserve = join(o.dataDir, 'segredo.novo')
  let inTransaction = false
  try {
    const ts = (o.agora?.() ?? new Date()).toISOString().replace(/[:.]/g, '-')
    const copyFolder = join(o.dataDir, 'copias')
    mkdirSync(copyFolder, { recursive: true, mode: 0o700 })
    const copy = join(copyFolder, `pre-troca-segredo-${ts}.db`)
    db.copy(copy)
    chmodSync(copy, 0o600)

    try {
      db.sql.exec('BEGIN IMMEDIATE')
      inTransaction = true
    } catch {
      throw new RotationError(
        'The database is in use by another process. Stop the server. Nothing was changed.',
      )
    }

    const p = readEncryptedValues(db)
    const doOpen = async (v: string) => {
      try {
        return await old.decifra(v)
      } catch {
        throw new RotationError(
          'A stored value did not open with the current secret. Nothing was changed. Check that it is the right secret.',
        )
      }
    }
    const vault: Line[] = []
    for (const l of p.cofre) vault.push({ chave: l.a as string, valor: await doOpen(l.v as string) })
    const secrets: Array<Line & { ws: string }> = []
    for (const l of p.segredos)
      secrets.push({ ws: l.a as string, chave: l.b as string, valor: await doOpen(l.v as string) })
    const people: Line[] = []
    for (const l of p.pessoas) people.push({ chave: l.a as string, valor: await doOpen(l.v as string) })

    const cVault = await Promise.all(vault.map(async (l) => [l.chave, await fresh.cifra(l.valor)] as const))
    const cSec = await Promise.all(
      secrets.map(async (l) => [l.ws, l.chave, await fresh.cifra(l.valor)] as const),
    )
    const cPes = await Promise.all(people.map(async (l) => [l.chave, await fresh.cifra(l.valor)] as const))
    recordSecretIn(reserve, o.segredoNovo)
    const check = async (lines: Array<Record<string, string>>, before: Line[]) => {
      if (lines.length !== before.length)
        throw new RotationError('The check found a different number of values.')
      for (let i = 0; i < lines.length; i++) {
        const read = await fresh.decifra(lines[i]?.v as string).catch(() => null)
        if (read !== before[i]?.valor)
          throw new RotationError(
            'The check failed: a value did not open with the new secret. Nothing was changed.',
          )
      }
    }
    try {
      for (const [id, v] of cVault) db.sql.query('UPDATE vault SET value = ? WHERE id = ?').run(v, id)
      for (const [ws, name, v] of cSec)
        db.sql.query('UPDATE secrets SET value = ? WHERE workspace_id = ? AND name = ?').run(v, ws, name)
      for (const [id, v] of cPes) db.sql.query('UPDATE people SET totp = ? WHERE id = ?').run(v, id)
      const after = readEncryptedValues(db)
      await check(after.cofre, vault)
      await check(after.segredos, secrets)
      await check(after.pessoas, people)
      db.sql.exec('COMMIT')
      inTransaction = false
    } catch (e) {
      if (inTransaction) db.sql.exec('ROLLBACK')
      inTransaction = false
      rmSync(reserve, { force: true })
      throw e
    }

    let savedIn: string
    try {
      if (o.ambiente) {
        recordInEnvironment(o.ambiente, o.segredoNovo)
        savedIn = o.ambiente
      } else {
        savedIn = join(o.dataDir, 'segredo')
        recordSecretIn(savedIn, o.segredoNovo)
      }
    } catch {
      throw new RotationError(
        `The swap was done, but the new secret could not be saved. It is in ${reserve}.`,
      )
    }
    rmSync(reserve, { force: true })
    return {
      copia: copy,
      cofre: vault.length,
      segredos: secrets.length,
      doisFatores: people.length,
      guardadoEm: savedIn,
    }
  } finally {
    if (inTransaction) {
      try {
        db.sql.exec('ROLLBACK')
      } catch {}
      rmSync(reserve, { force: true })
    }
    db.close()
  }
}
