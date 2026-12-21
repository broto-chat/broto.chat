import { describe, expect, test } from 'bun:test'
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Banco } from '@broto/db'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { criaCifra } from './cifra'
import { ErroTroca, geraSegredo, trocaSegredo } from './trocaSegredo'

const ANTIGO = 'a'.repeat(40)
const NOVO = 'b'.repeat(40)

async function cenario() {
  const dir = pastaTemporaria('troca-')
  const db = new Banco(join(dir, 'broto.db'))
  const c = await criaCifra(ANTIGO)
  const p = db.criaPessoa('a@b.c', 'Ana', 'hash')
  const wsId = db.criaWorkspace('W', p.id).id
  db.guardaSegredo(wsId, 'OPENAI', await c.cifra('sk-token-1'))
  db.guardaSegredo(wsId, 'maquina:1', await c.cifra('tok-maq'))
  db.criaItemCofre(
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
  db.atualizaPessoa(p.id, { totp: await c.cifra('JBSWY3DPEHPK3PXP') })
  db.fecha()
  return { dir, wsId, pessoaId: p.id }
}

describe('troca do segredo mestre', () => {
  test('recifra cofre, segredos e 2FA; abre com o novo e não com o antigo', async () => {
    const { dir, wsId, pessoaId } = await cenario()
    const r = await trocaSegredo({ dataDir: dir, segredoAntigo: ANTIGO, segredoNovo: NOVO })
    expect(r).toMatchObject({ cofre: 1, segredos: 2, doisFatores: 1 })
    const novo = await criaCifra(NOVO)
    const velho = await criaCifra(ANTIGO)
    const db = new Banco(join(dir, 'broto.db'))
    const seg = db.sql
      .query('SELECT valor FROM segredos WHERE workspace_id = ? AND nome = ?')
      .get(wsId, 'OPENAI') as {
      valor: string
    }
    expect(await novo.decifra(seg.valor)).toBe('sk-token-1')
    await expect(velho.decifra(seg.valor)).rejects.toThrow()
    const cofre = db.sql.query('SELECT valor FROM cofre').get() as { valor: string }
    expect(await novo.decifra(cofre.valor)).toBe('ghp_valor')
    const pes = db.sql.query('SELECT totp FROM pessoas WHERE id = ?').get(pessoaId) as { totp: string }
    expect(await novo.decifra(pes.totp)).toBe('JBSWY3DPEHPK3PXP')
    db.fecha()
  })

  test('faz cópia antes, e a cópia ainda abre com o segredo antigo', async () => {
    const { dir } = await cenario()
    const r = await trocaSegredo({ dataDir: dir, segredoAntigo: ANTIGO, segredoNovo: NOVO })
    expect(existsSync(r.copia)).toBe(true)
    expect(statSync(r.copia).mode & 0o777).toBe(0o600)
    const velho = await criaCifra(ANTIGO)
    const copia = new Banco(r.copia)
    const seg = copia.sql.query("SELECT valor FROM segredos WHERE nome = 'OPENAI'").get() as { valor: string }
    expect(await velho.decifra(seg.valor)).toBe('sk-token-1')
    copia.fecha()
  })

  test('guarda o segredo novo em DATA_DIR/segredo (600) e não deixa a reserva', async () => {
    const { dir } = await cenario()
    const r = await trocaSegredo({ dataDir: dir, segredoAntigo: ANTIGO, segredoNovo: NOVO })
    expect(r.guardadoEm).toBe(join(dir, 'segredo'))
    expect(readFileSync(r.guardadoEm, 'utf8').trim()).toBe(NOVO)
    expect(statSync(r.guardadoEm).mode & 0o777).toBe(0o600)
    expect(existsSync(join(dir, 'segredo.novo'))).toBe(false)
    expect(readdirSync(dir).filter((f) => f.endsWith('.tmp'))).toEqual([])
  })

  test('troca feita mas sem conseguir gravar o segredo novo: ele fica na reserva, sem aparecer no erro', async () => {
    const { dir } = await cenario()
    mkdirSync(join(dir, 'segredo'))
    writeFileSync(join(dir, 'segredo', 'ocupa'), '')
    const erro = await trocaSegredo({ dataDir: dir, segredoAntigo: ANTIGO, segredoNovo: NOVO }).catch(
      (e: Error) => e,
    )
    expect(erro).toBeInstanceOf(ErroTroca)
    expect(String((erro as Error).message)).toContain(join(dir, 'segredo.novo'))
    expect(String((erro as Error).message)).not.toContain(NOVO)
    expect(readFileSync(join(dir, 'segredo.novo'), 'utf8').trim()).toBe(NOVO)
    expect(statSync(join(dir, 'segredo.novo')).mode & 0o777).toBe(0o600)
    expect(readdirSync(dir).filter((f) => f.endsWith('.tmp'))).toEqual([])
    const db = new Banco(join(dir, 'broto.db'))
    const seg = db.sql.query("SELECT valor FROM segredos WHERE nome = 'OPENAI'").get() as { valor: string }
    expect(await (await criaCifra(NOVO)).decifra(seg.valor)).toBe('sk-token-1')
    db.fecha()
  })

  test('reescreve só a linha BROTO_SECRET do arquivo de ambiente', async () => {
    const { dir } = await cenario()
    const amb = join(dir, 'broto.env')
    writeFileSync(amb, `PORT=3000\nBROTO_SECRET=${ANTIGO}\nHOST=0.0.0.0\n`)
    chmodSync(amb, 0o640)
    await trocaSegredo({ dataDir: dir, segredoAntigo: ANTIGO, segredoNovo: NOVO, ambiente: amb })
    expect(readFileSync(amb, 'utf8')).toBe(`PORT=3000\nBROTO_SECRET=${NOVO}\nHOST=0.0.0.0\n`)
    expect(statSync(amb).mode & 0o777).toBe(0o640) // mantém o modo do original
    expect(existsSync(`${amb}.tmp`)).toBe(false)
  })

  test('segredo atual errado: para sem mudar nada', async () => {
    const { dir } = await cenario()
    const antes = readFileSync(join(dir, 'broto.db'))
    await expect(
      trocaSegredo({ dataDir: dir, segredoAntigo: 'c'.repeat(40), segredoNovo: NOVO }),
    ).rejects.toThrow(/Nothing was changed/)
    const db = new Banco(join(dir, 'broto.db'))
    const seg = db.sql.query("SELECT valor FROM segredos WHERE nome = 'OPENAI'").get() as { valor: string }
    expect(await (await criaCifra(ANTIGO)).decifra(seg.valor)).toBe('sk-token-1')
    db.fecha()
    expect(antes.length).toBeGreaterThan(0)
    expect(existsSync(join(dir, 'segredo'))).toBe(false)
  })

  test('recusa segredo novo curto ou igual ao atual', async () => {
    const { dir } = await cenario()
    await expect(
      trocaSegredo({ dataDir: dir, segredoAntigo: ANTIGO, segredoNovo: 'curto' }),
    ).rejects.toBeInstanceOf(ErroTroca)
    await expect(
      trocaSegredo({ dataDir: dir, segredoAntigo: ANTIGO, segredoNovo: ANTIGO }),
    ).rejects.toBeInstanceOf(ErroTroca)
  })

  test('o relatório e os erros nunca carregam nenhum dos segredos nem os valores', async () => {
    const { dir } = await cenario()
    const r = await trocaSegredo({ dataDir: dir, segredoAntigo: ANTIGO, segredoNovo: NOVO })
    const texto = JSON.stringify(r)
    for (const s of [ANTIGO, NOVO, 'sk-token-1', 'ghp_valor']) expect(texto).not.toContain(s)
    const erro = await trocaSegredo({
      dataDir: dir,
      segredoAntigo: ANTIGO,
      segredoNovo: 'x'.repeat(40),
    }).catch((e: Error) => e.message)
    for (const s of [ANTIGO, NOVO, 'x'.repeat(40)]) expect(String(erro)).not.toContain(s)
  })

  test('segredos gerados são únicos e longos', () => {
    const a = geraSegredo()
    expect(a.length).toBeGreaterThanOrEqual(32)
    expect(a).not.toBe(geraSegredo())
  })

  test('a pasta de cópias só é legível pelo dono', async () => {
    const { dir } = await cenario()
    await trocaSegredo({ dataDir: dir, segredoAntigo: ANTIGO, segredoNovo: NOVO })
    expect(statSync(join(dir, 'copias')).mode & 0o777).toBe(0o700)
    expect(readdirSync(join(dir, 'copias')).length).toBe(1)
  })

  test('troca todas as linhas BROTO_SECRET, com export e aspas', async () => {
    const { dir } = await cenario()
    const amb = join(dir, 'broto.env')
    writeFileSync(
      amb,
      `PORT=3000\nBROTO_SECRET=${ANTIGO}\nexport BROTO_SECRET="${ANTIGO}"\n  BROTO_SECRET = ${ANTIGO}\n`,
    )
    await trocaSegredo({ dataDir: dir, segredoAntigo: ANTIGO, segredoNovo: NOVO, ambiente: amb })
    const txt = readFileSync(amb, 'utf8')
    expect(txt).not.toContain(ANTIGO)
    expect(txt.match(new RegExp(NOVO, 'g'))?.length).toBe(3)
    expect(txt).toContain('export BROTO_SECRET=')
  })

  test('ambiente que não dá para gravar: para antes de mexer no banco', async () => {
    const { dir } = await cenario()
    const amb = join(dir, 'sem-pasta', 'broto.env')
    const falso = join(dir, 'amb-com-segredo-solto.env')
    writeFileSync(falso, `# ${ANTIGO}\nPORT=1\n`)
    await expect(
      trocaSegredo({ dataDir: dir, segredoAntigo: ANTIGO, segredoNovo: NOVO, ambiente: falso }),
    ).rejects.toThrow(/Nothing was changed/)
    await expect(
      trocaSegredo({ dataDir: dir, segredoAntigo: ANTIGO, segredoNovo: NOVO, ambiente: amb }),
    ).rejects.toThrow()
    const db = new Banco(join(dir, 'broto.db'))
    const seg = db.sql.query("SELECT valor FROM segredos WHERE nome = 'OPENAI'").get() as { valor: string }
    expect(await (await criaCifra(ANTIGO)).decifra(seg.valor)).toBe('sk-token-1')
    db.fecha()
    expect(existsSync(join(dir, 'segredo.novo'))).toBe(false)
  })

  test('outro escritor segurando o banco: para limpo, sem reserva nem troca', async () => {
    const { dir } = await cenario()
    const outro = new Banco(join(dir, 'broto.db'))
    outro.sql.exec('BEGIN IMMEDIATE')
    await expect(trocaSegredo({ dataDir: dir, segredoAntigo: ANTIGO, segredoNovo: NOVO })).rejects.toThrow(
      /in use/,
    )
    outro.sql.exec('ROLLBACK')
    outro.fecha()
    expect(existsSync(join(dir, 'segredo.novo'))).toBe(false)
    expect(existsSync(join(dir, 'segredo'))).toBe(false)
    const db = new Banco(join(dir, 'broto.db'))
    const seg = db.sql.query("SELECT valor FROM segredos WHERE nome = 'OPENAI'").get() as { valor: string }
    expect(await (await criaCifra(ANTIGO)).decifra(seg.valor)).toBe('sk-token-1')
    db.fecha()
  })
})
