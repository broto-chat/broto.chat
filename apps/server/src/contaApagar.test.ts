import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { criaApp } from './app'
import { codigoTotp } from './auth'
import { criaCifra } from './cifra'

const dir = pastaTemporaria('broto-apagar-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
let app: ReturnType<typeof criaApp>
const banco = new Banco()

beforeAll(async () => {
  app = criaApp({ config: cfg, db: banco, cifra: await criaCifra('y'.repeat(32)) })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

const navegador = () => {
  let cookie = ''
  return async (
    metodo: string,
    caminho: string,
    corpo?: unknown,
  ): Promise<{ status: number; dados: Json }> => {
    const r = await app.app.request(caminho, {
      method: metodo,
      headers: { 'content-type': 'application/json', cookie, 'user-agent': 'Mozilla/5.0 Chrome/140' },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    const tipo = r.headers.get('content-type') ?? ''
    return { status: r.status, dados: tipo.includes('json') ? await r.json() : await r.text() }
  }
}

describe('delete your own account (#635)', () => {
  test('asks for the password, locks the sole owner with a team and deletes the rest', async () => {
    const ana = navegador()
    const r = await ana('POST', '/api/account/signup', {
      nome: 'Ana',
      email: 'ana@ex.com',
      senha: '12345678',
    })
    const ws = r.dados.workspaces[0].id
    const pessoaId = banco.pessoaPorEmail('ana@ex.com')?.id

    // sem confirmar ou com senha errada: nada acontece
    expect((await ana('DELETE', '/api/account', { senha: '12345678' })).status).toBe(400)
    expect((await ana('DELETE', '/api/account', { senha: 'errada123', confirma: true })).status).toBe(403)

    // dono único com mais gente no time: trava e diz qual workspace
    const bia = banco.criaPessoa('bia@ex.com', 'Bia', 'x')
    banco.adicionaMembro(ws, bia.id, 'member')
    const trava = await ana('DELETE', '/api/account', { senha: '12345678', confirma: true })
    expect(trava.status).toBe(409)
    expect(trava.dados.workspaces[0].id).toBe(ws)

    // passando a posse, a conta some e o workspace fica com a Bia
    banco.mudaCargo(ws, bia.id, 'owner')
    const ok = await ana('DELETE', '/api/account', { senha: '12345678', confirma: true })
    expect(ok.status).toBe(200)
    expect(banco.workspace(ws)).not.toBeNull()
    expect(banco.membros(ws).map((m) => m.id)).toEqual([bia.id])
    expect((await ana('GET', '/api/account')).dados.pessoa).toBeNull()
    expect(
      (await ana('POST', '/api/account/sign-in', { email: 'ana@ex.com', senha: '12345678' })).status,
    ).toBe(401)
    expect(banco.pessoa(pessoaId ?? '')).toBeNull()
  })

  test('sole owner and only on the team deletes the workspace too', async () => {
    const leo = navegador()
    const r = await leo('POST', '/api/account/signup', {
      nome: 'Leo',
      email: 'leo@ex.com',
      senha: '12345678',
    })
    const ws = r.dados.workspaces[0].id
    const ok = await leo('DELETE', '/api/account', { senha: '12345678', confirma: true })
    expect(ok.status).toBe(200)
    expect(banco.workspace(ws)).toBeNull()
  })

  test('with 2FA on, the password alone does not delete; with the code it does', async () => {
    const zeca = navegador()
    await zeca('POST', '/api/account/signup', { nome: 'Zeca', email: 'zeca@ex.com', senha: '12345678' })
    const i = await zeca('POST', '/api/account/two-factor/start')
    await zeca('POST', '/api/account/two-factor/enable', {
      segredo: i.dados.segredo,
      codigo: codigoTotp(i.dados.segredo, Date.now() - 30_000),
    })
    const sem = await zeca('DELETE', '/api/account', { senha: '12345678', confirma: true })
    expect(sem.status).toBe(401)
    expect(sem.dados.precisaCodigo).toBe(true)
    expect(banco.pessoaPorEmail('zeca@ex.com')).not.toBeNull()
    const com = await zeca('DELETE', '/api/account', {
      senha: '12345678',
      confirma: true,
      codigo: codigoTotp(i.dados.segredo, Date.now() + 30_000),
    })
    expect(com.status).toBe(200)
    expect(banco.pessoaPorEmail('zeca@ex.com')).toBeNull()
  })
})
