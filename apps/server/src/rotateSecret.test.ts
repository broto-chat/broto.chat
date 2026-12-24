import { describe, expect, test } from 'bun:test'
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createCipher } from './cipher'
import { generateSecret, RotationError, rotateSecret } from './rotateSecret'

const OLD = 'a'.repeat(40)
const NEW = 'b'.repeat(40)

async function scenario() {
  const dir = temporaryFolder('troca-')
  const db = new Db(join(dir, 'broto.db'))
  const c = await createCipher(OLD)
  const p = db.createPerson('a@b.c', 'Ana', 'hash')
  const wsId = db.createWorkspace('W', p.id).id
  db.saveSecret(wsId, 'OPENAI', await c.cifra('sk-token-1'))
  db.saveSecret(wsId, 'maquina:1', await c.cifra('tok-maq'))
  db.createVaultItem(
    {
      workspaceId: wsId,
      tipo: 'chave',
      nome: 'GITHUB_TOKEN',
      site: '',
      usuario: '',
      descricao: '',
      agentes: null,
      criadoPor: p.id,
    },
    await c.cifra('ghp_valor'),
  )
  db.updatePerson(p.id, { totp: await c.cifra('JBSWY3DPEHPK3PXP') })
  db.close()
  return { dir, wsId, pessoaId: p.id }
}

describe('master secret rotation', () => {
  test('re-encrypts vault, secrets and 2FA; opens with the new one and not with the old', async () => {
    const { dir, wsId, pessoaId } = await scenario()
    const r = await rotateSecret({ dataDir: dir, segredoAntigo: OLD, segredoNovo: NEW })
    expect(r).toMatchObject({ cofre: 1, segredos: 2, doisFatores: 1 })
    const fresh = await createCipher(NEW)
    const old = await createCipher(OLD)
    const db = new Db(join(dir, 'broto.db'))
    const sec = db.sql
      .query('SELECT value FROM secrets WHERE workspace_id = ? AND name = ?')
      .get(wsId, 'OPENAI') as {
      value: string
    }
    expect(await fresh.decifra(sec.value)).toBe('sk-token-1')
    await expect(old.decifra(sec.value)).rejects.toThrow()
    const vault = db.sql.query('SELECT value FROM vault').get() as { value: string }
    expect(await fresh.decifra(vault.value)).toBe('ghp_valor')
    const pes = db.sql.query('SELECT totp FROM people WHERE id = ?').get(pessoaId) as { totp: string }
    expect(await fresh.decifra(pes.totp)).toBe('JBSWY3DPEHPK3PXP')
    db.close()
  })

  test('makes a backup first, and the backup still opens with the old secret', async () => {
    const { dir } = await scenario()
    const r = await rotateSecret({ dataDir: dir, segredoAntigo: OLD, segredoNovo: NEW })
    expect(existsSync(r.copia)).toBe(true)
    expect(statSync(r.copia).mode & 0o777).toBe(0o600)
    const old = await createCipher(OLD)
    const copy = new Db(r.copia)
    const sec = copy.sql.query("SELECT value FROM secrets WHERE name = 'OPENAI'").get() as { value: string }
    expect(await old.decifra(sec.value)).toBe('sk-token-1')
    copy.close()
  })

  test('stores the new secret in DATA_DIR/segredo (600) and leaves no spare', async () => {
    const { dir } = await scenario()
    const r = await rotateSecret({ dataDir: dir, segredoAntigo: OLD, segredoNovo: NEW })
    expect(r.guardadoEm).toBe(join(dir, 'segredo'))
    expect(readFileSync(r.guardadoEm, 'utf8').trim()).toBe(NEW)
    expect(statSync(r.guardadoEm).mode & 0o777).toBe(0o600)
    expect(existsSync(join(dir, 'segredo.novo'))).toBe(false)
    expect(readdirSync(dir).filter((f) => f.endsWith('.tmp'))).toEqual([])
  })

  test('rotation done but the new secret could not be written: it stays in the spare, without showing in the error', async () => {
    const { dir } = await scenario()
    mkdirSync(join(dir, 'segredo'))
    writeFileSync(join(dir, 'segredo', 'ocupa'), '')
    const error = await rotateSecret({ dataDir: dir, segredoAntigo: OLD, segredoNovo: NEW }).catch(
      (e: Error) => e,
    )
    expect(error).toBeInstanceOf(RotationError)
    expect(String((error as Error).message)).toContain(join(dir, 'segredo.novo'))
    expect(String((error as Error).message)).not.toContain(NEW)
    expect(readFileSync(join(dir, 'segredo.novo'), 'utf8').trim()).toBe(NEW)
    expect(statSync(join(dir, 'segredo.novo')).mode & 0o777).toBe(0o600)
    expect(readdirSync(dir).filter((f) => f.endsWith('.tmp'))).toEqual([])
    const db = new Db(join(dir, 'broto.db'))
    const sec = db.sql.query("SELECT value FROM secrets WHERE name = 'OPENAI'").get() as { value: string }
    expect(await (await createCipher(NEW)).decifra(sec.value)).toBe('sk-token-1')
    db.close()
  })

  test('rewrites only the BROTO_SECRET line of the environment file', async () => {
    const { dir } = await scenario()
    const env = join(dir, 'broto.env')
    writeFileSync(env, `PORT=3000\nBROTO_SECRET=${OLD}\nHOST=0.0.0.0\n`)
    chmodSync(env, 0o640)
    await rotateSecret({ dataDir: dir, segredoAntigo: OLD, segredoNovo: NEW, ambiente: env })
    expect(readFileSync(env, 'utf8')).toBe(`PORT=3000\nBROTO_SECRET=${NEW}\nHOST=0.0.0.0\n`)
    expect(statSync(env).mode & 0o777).toBe(0o640) // mantém o modo do original
    expect(existsSync(`${env}.tmp`)).toBe(false)
  })

  test('wrong current secret: stops without changing anything', async () => {
    const { dir } = await scenario()
    const before = readFileSync(join(dir, 'broto.db'))
    await expect(
      rotateSecret({ dataDir: dir, segredoAntigo: 'c'.repeat(40), segredoNovo: NEW }),
    ).rejects.toThrow(/Nothing was changed/)
    const db = new Db(join(dir, 'broto.db'))
    const sec = db.sql.query("SELECT value FROM secrets WHERE name = 'OPENAI'").get() as { value: string }
    expect(await (await createCipher(OLD)).decifra(sec.value)).toBe('sk-token-1')
    db.close()
    expect(before.length).toBeGreaterThan(0)
    expect(existsSync(join(dir, 'segredo'))).toBe(false)
  })

  test('refuses a short new secret or one equal to the current', async () => {
    const { dir } = await scenario()
    await expect(
      rotateSecret({ dataDir: dir, segredoAntigo: OLD, segredoNovo: 'curto' }),
    ).rejects.toBeInstanceOf(RotationError)
    await expect(rotateSecret({ dataDir: dir, segredoAntigo: OLD, segredoNovo: OLD })).rejects.toBeInstanceOf(
      RotationError,
    )
  })

  test('the report and the errors never carry any of the secrets or the values', async () => {
    const { dir } = await scenario()
    const r = await rotateSecret({ dataDir: dir, segredoAntigo: OLD, segredoNovo: NEW })
    const text = JSON.stringify(r)
    for (const s of [OLD, NEW, 'sk-token-1', 'ghp_valor']) expect(text).not.toContain(s)
    const error = await rotateSecret({
      dataDir: dir,
      segredoAntigo: OLD,
      segredoNovo: 'x'.repeat(40),
    }).catch((e: Error) => e.message)
    for (const s of [OLD, NEW, 'x'.repeat(40)]) expect(String(error)).not.toContain(s)
  })

  test('generated secrets are unique and long', () => {
    const a = generateSecret()
    expect(a.length).toBeGreaterThanOrEqual(32)
    expect(a).not.toBe(generateSecret())
  })

  test('the backups folder is only readable by the owner', async () => {
    const { dir } = await scenario()
    await rotateSecret({ dataDir: dir, segredoAntigo: OLD, segredoNovo: NEW })
    expect(statSync(join(dir, 'copias')).mode & 0o777).toBe(0o700)
    expect(readdirSync(join(dir, 'copias')).length).toBe(1)
  })

  test('replaces all BROTO_SECRET lines, with export and quotes', async () => {
    const { dir } = await scenario()
    const env = join(dir, 'broto.env')
    writeFileSync(
      env,
      `PORT=3000\nBROTO_SECRET=${OLD}\nexport BROTO_SECRET="${OLD}"\n  BROTO_SECRET = ${OLD}\n`,
    )
    await rotateSecret({ dataDir: dir, segredoAntigo: OLD, segredoNovo: NEW, ambiente: env })
    const txt = readFileSync(env, 'utf8')
    expect(txt).not.toContain(OLD)
    expect(txt.match(new RegExp(NEW, 'g'))?.length).toBe(3)
    expect(txt).toContain('export BROTO_SECRET=')
  })

  test('environment that cannot be written: stops before touching the database', async () => {
    const { dir } = await scenario()
    const env = join(dir, 'sem-pasta', 'broto.env')
    const fake = join(dir, 'amb-com-segredo-solto.env')
    writeFileSync(fake, `# ${OLD}\nPORT=1\n`)
    await expect(
      rotateSecret({ dataDir: dir, segredoAntigo: OLD, segredoNovo: NEW, ambiente: fake }),
    ).rejects.toThrow(/Nothing was changed/)
    await expect(
      rotateSecret({ dataDir: dir, segredoAntigo: OLD, segredoNovo: NEW, ambiente: env }),
    ).rejects.toThrow()
    const db = new Db(join(dir, 'broto.db'))
    const sec = db.sql.query("SELECT value FROM secrets WHERE name = 'OPENAI'").get() as { value: string }
    expect(await (await createCipher(OLD)).decifra(sec.value)).toBe('sk-token-1')
    db.close()
    expect(existsSync(join(dir, 'segredo.novo'))).toBe(false)
  })

  test('another writer holding the database: stops clean, with no spare or rotation', async () => {
    const { dir } = await scenario()
    const other = new Db(join(dir, 'broto.db'))
    other.sql.exec('BEGIN IMMEDIATE')
    await expect(rotateSecret({ dataDir: dir, segredoAntigo: OLD, segredoNovo: NEW })).rejects.toThrow(
      /in use/,
    )
    other.sql.exec('ROLLBACK')
    other.close()
    expect(existsSync(join(dir, 'segredo.novo'))).toBe(false)
    expect(existsSync(join(dir, 'segredo'))).toBe(false)
    const db = new Db(join(dir, 'broto.db'))
    const sec = db.sql.query("SELECT value FROM secrets WHERE name = 'OPENAI'").get() as { value: string }
    expect(await (await createCipher(OLD)).decifra(sec.value)).toBe('sk-token-1')
    db.close()
  })
})
