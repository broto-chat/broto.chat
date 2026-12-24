import { describe, expect, test } from 'bun:test'
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createCipher } from './cipher'
import { generateSecret, RotationError, rotateSecret } from './rotateSecret'

const ANTIGO = 'a'.repeat(40)
const NOVO = 'b'.repeat(40)

async function cenario() {
  const dir = temporaryFolder('troca-')
  const db = new Db(join(dir, 'broto.db'))
  const c = await createCipher(ANTIGO)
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
    const { dir, wsId, pessoaId } = await cenario()
    const r = await rotateSecret({ dataDir: dir, segredoAntigo: ANTIGO, segredoNovo: NOVO })
    expect(r).toMatchObject({ cofre: 1, segredos: 2, doisFatores: 1 })
    const novo = await createCipher(NOVO)
    const velho = await createCipher(ANTIGO)
    const db = new Db(join(dir, 'broto.db'))
    const seg = db.sql
      .query('SELECT value FROM secrets WHERE workspace_id = ? AND name = ?')
      .get(wsId, 'OPENAI') as {
      value: string
    }
    expect(await novo.decifra(seg.value)).toBe('sk-token-1')
    await expect(velho.decifra(seg.value)).rejects.toThrow()
    const cofre = db.sql.query('SELECT value FROM vault').get() as { value: string }
    expect(await novo.decifra(cofre.value)).toBe('ghp_valor')
    const pes = db.sql.query('SELECT totp FROM people WHERE id = ?').get(pessoaId) as { totp: string }
    expect(await novo.decifra(pes.totp)).toBe('JBSWY3DPEHPK3PXP')
    db.close()
  })

  test('makes a backup first, and the backup still opens with the old secret', async () => {
    const { dir } = await cenario()
    const r = await rotateSecret({ dataDir: dir, segredoAntigo: ANTIGO, segredoNovo: NOVO })
    expect(existsSync(r.copia)).toBe(true)
    expect(statSync(r.copia).mode & 0o777).toBe(0o600)
    const velho = await createCipher(ANTIGO)
    const copia = new Db(r.copia)
    const seg = copia.sql.query("SELECT value FROM secrets WHERE name = 'OPENAI'").get() as { value: string }
    expect(await velho.decifra(seg.value)).toBe('sk-token-1')
    copia.close()
  })

  test('stores the new secret in DATA_DIR/segredo (600) and leaves no spare', async () => {
    const { dir } = await cenario()
    const r = await rotateSecret({ dataDir: dir, segredoAntigo: ANTIGO, segredoNovo: NOVO })
    expect(r.guardadoEm).toBe(join(dir, 'segredo'))
    expect(readFileSync(r.guardadoEm, 'utf8').trim()).toBe(NOVO)
    expect(statSync(r.guardadoEm).mode & 0o777).toBe(0o600)
    expect(existsSync(join(dir, 'segredo.novo'))).toBe(false)
    expect(readdirSync(dir).filter((f) => f.endsWith('.tmp'))).toEqual([])
  })

  test('rotation done but the new secret could not be written: it stays in the spare, without showing in the error', async () => {
    const { dir } = await cenario()
    mkdirSync(join(dir, 'segredo'))
    writeFileSync(join(dir, 'segredo', 'ocupa'), '')
    const erro = await rotateSecret({ dataDir: dir, segredoAntigo: ANTIGO, segredoNovo: NOVO }).catch(
      (e: Error) => e,
    )
    expect(erro).toBeInstanceOf(RotationError)
    expect(String((erro as Error).message)).toContain(join(dir, 'segredo.novo'))
    expect(String((erro as Error).message)).not.toContain(NOVO)
    expect(readFileSync(join(dir, 'segredo.novo'), 'utf8').trim()).toBe(NOVO)
    expect(statSync(join(dir, 'segredo.novo')).mode & 0o777).toBe(0o600)
    expect(readdirSync(dir).filter((f) => f.endsWith('.tmp'))).toEqual([])
    const db = new Db(join(dir, 'broto.db'))
    const seg = db.sql.query("SELECT value FROM secrets WHERE name = 'OPENAI'").get() as { value: string }
    expect(await (await createCipher(NOVO)).decifra(seg.value)).toBe('sk-token-1')
    db.close()
  })

  test('rewrites only the BROTO_SECRET line of the environment file', async () => {
    const { dir } = await cenario()
    const amb = join(dir, 'broto.env')
    writeFileSync(amb, `PORT=3000\nBROTO_SECRET=${ANTIGO}\nHOST=0.0.0.0\n`)
    chmodSync(amb, 0o640)
    await rotateSecret({ dataDir: dir, segredoAntigo: ANTIGO, segredoNovo: NOVO, ambiente: amb })
    expect(readFileSync(amb, 'utf8')).toBe(`PORT=3000\nBROTO_SECRET=${NOVO}\nHOST=0.0.0.0\n`)
    expect(statSync(amb).mode & 0o777).toBe(0o640) // mantém o modo do original
    expect(existsSync(`${amb}.tmp`)).toBe(false)
  })

  test('wrong current secret: stops without changing anything', async () => {
    const { dir } = await cenario()
    const antes = readFileSync(join(dir, 'broto.db'))
    await expect(
      rotateSecret({ dataDir: dir, segredoAntigo: 'c'.repeat(40), segredoNovo: NOVO }),
    ).rejects.toThrow(/Nothing was changed/)
    const db = new Db(join(dir, 'broto.db'))
    const seg = db.sql.query("SELECT value FROM secrets WHERE name = 'OPENAI'").get() as { value: string }
    expect(await (await createCipher(ANTIGO)).decifra(seg.value)).toBe('sk-token-1')
    db.close()
    expect(antes.length).toBeGreaterThan(0)
    expect(existsSync(join(dir, 'segredo'))).toBe(false)
  })

  test('refuses a short new secret or one equal to the current', async () => {
    const { dir } = await cenario()
    await expect(
      rotateSecret({ dataDir: dir, segredoAntigo: ANTIGO, segredoNovo: 'curto' }),
    ).rejects.toBeInstanceOf(RotationError)
    await expect(
      rotateSecret({ dataDir: dir, segredoAntigo: ANTIGO, segredoNovo: ANTIGO }),
    ).rejects.toBeInstanceOf(RotationError)
  })

  test('the report and the errors never carry any of the secrets or the values', async () => {
    const { dir } = await cenario()
    const r = await rotateSecret({ dataDir: dir, segredoAntigo: ANTIGO, segredoNovo: NOVO })
    const texto = JSON.stringify(r)
    for (const s of [ANTIGO, NOVO, 'sk-token-1', 'ghp_valor']) expect(texto).not.toContain(s)
    const erro = await rotateSecret({
      dataDir: dir,
      segredoAntigo: ANTIGO,
      segredoNovo: 'x'.repeat(40),
    }).catch((e: Error) => e.message)
    for (const s of [ANTIGO, NOVO, 'x'.repeat(40)]) expect(String(erro)).not.toContain(s)
  })

  test('generated secrets are unique and long', () => {
    const a = generateSecret()
    expect(a.length).toBeGreaterThanOrEqual(32)
    expect(a).not.toBe(generateSecret())
  })

  test('the backups folder is only readable by the owner', async () => {
    const { dir } = await cenario()
    await rotateSecret({ dataDir: dir, segredoAntigo: ANTIGO, segredoNovo: NOVO })
    expect(statSync(join(dir, 'copias')).mode & 0o777).toBe(0o700)
    expect(readdirSync(join(dir, 'copias')).length).toBe(1)
  })

  test('replaces all BROTO_SECRET lines, with export and quotes', async () => {
    const { dir } = await cenario()
    const amb = join(dir, 'broto.env')
    writeFileSync(
      amb,
      `PORT=3000\nBROTO_SECRET=${ANTIGO}\nexport BROTO_SECRET="${ANTIGO}"\n  BROTO_SECRET = ${ANTIGO}\n`,
    )
    await rotateSecret({ dataDir: dir, segredoAntigo: ANTIGO, segredoNovo: NOVO, ambiente: amb })
    const txt = readFileSync(amb, 'utf8')
    expect(txt).not.toContain(ANTIGO)
    expect(txt.match(new RegExp(NOVO, 'g'))?.length).toBe(3)
    expect(txt).toContain('export BROTO_SECRET=')
  })

  test('environment that cannot be written: stops before touching the database', async () => {
    const { dir } = await cenario()
    const amb = join(dir, 'sem-pasta', 'broto.env')
    const falso = join(dir, 'amb-com-segredo-solto.env')
    writeFileSync(falso, `# ${ANTIGO}\nPORT=1\n`)
    await expect(
      rotateSecret({ dataDir: dir, segredoAntigo: ANTIGO, segredoNovo: NOVO, ambiente: falso }),
    ).rejects.toThrow(/Nothing was changed/)
    await expect(
      rotateSecret({ dataDir: dir, segredoAntigo: ANTIGO, segredoNovo: NOVO, ambiente: amb }),
    ).rejects.toThrow()
    const db = new Db(join(dir, 'broto.db'))
    const seg = db.sql.query("SELECT value FROM secrets WHERE name = 'OPENAI'").get() as { value: string }
    expect(await (await createCipher(ANTIGO)).decifra(seg.value)).toBe('sk-token-1')
    db.close()
    expect(existsSync(join(dir, 'segredo.novo'))).toBe(false)
  })

  test('another writer holding the database: stops clean, with no spare or rotation', async () => {
    const { dir } = await cenario()
    const outro = new Db(join(dir, 'broto.db'))
    outro.sql.exec('BEGIN IMMEDIATE')
    await expect(rotateSecret({ dataDir: dir, segredoAntigo: ANTIGO, segredoNovo: NOVO })).rejects.toThrow(
      /in use/,
    )
    outro.sql.exec('ROLLBACK')
    outro.close()
    expect(existsSync(join(dir, 'segredo.novo'))).toBe(false)
    expect(existsSync(join(dir, 'segredo'))).toBe(false)
    const db = new Db(join(dir, 'broto.db'))
    const seg = db.sql.query("SELECT value FROM secrets WHERE name = 'OPENAI'").get() as { value: string }
    expect(await (await createCipher(ANTIGO)).decifra(seg.value)).toBe('sk-token-1')
    db.close()
  })
})
