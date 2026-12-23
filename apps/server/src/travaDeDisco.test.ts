import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { criaApp } from './app'
import { criaCifra } from './cifra'
import { DISCO_DESTRAVA, DISCO_TRAVA, deveTravar, passaTravado, TravaDeDisco } from './travaDeDisco'

// 17/12/2026: com 14 agentes testando e montando no mesmo Mac, o disco caiu de 5 GB para 2 GB em
// 15 minutos, o banco passou a dar "disk I/O error" e o servidor caiu e voltou no meio do trabalho.

const GB = 1024 ** 3
// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

describe('when to lock', () => {
  test('locks below 2 GB, and only unlocks at 3 GB: at the edge it does not flip on and off', () => {
    expect(deveTravar(5 * GB, false)).toBe(false)
    expect(deveTravar(DISCO_TRAVA + 1, false)).toBe(false)
    expect(deveTravar(DISCO_TRAVA - 1, false)).toBe(true)
    expect(deveTravar(2.5 * GB, true)).toBe(true)
    expect(deveTravar(DISCO_DESTRAVA - 1, true)).toBe(true)
    expect(deveTravar(DISCO_DESTRAVA, true)).toBe(false)
  })

  test('without a disk reading, nothing changes', () => {
    expect(deveTravar(null, false)).toBe(false)
    expect(deveTravar(null, true)).toBe(true)
    expect(deveTravar(Number.NaN, true)).toBe(true)
  })

  test('locked, reading, deleting, signing in, signing out and freeing space still pass; the rest that writes, no', () => {
    expect(passaTravado('GET', '/api/w/x/conversations')).toBe(true)
    expect(passaTravado('DELETE', '/api/w/x/deliveries/1')).toBe(true)
    expect(passaTravado('POST', '/api/account/sign-in')).toBe(true)
    expect(passaTravado('POST', '/api/account/sign-out')).toBe(true)
    expect(passaTravado('POST', '/api/server/disk/old-backups')).toBe(true)
    expect(passaTravado('POST', '/api/w/x/conversations/c/messages')).toBe(false)
    expect(passaTravado('PATCH', '/api/w/x/tasks/t')).toBe(false)
    expect(passaTravado('PUT', '/api/w/x/ajustes')).toBe(false)
  })

  test('the class calls lock and unlock only once per pass', () => {
    let livre = 10 * GB
    const chamadas: string[] = []
    const t = new TravaDeDisco({
      ler: () => ({ livre, total: 100 * GB }),
      aoTravar: () => chamadas.push('trava'),
      aoDestravar: () => chamadas.push('destrava'),
    })
    expect(t.confere()).toBe(false)
    livre = 1.5 * GB
    expect(t.confere()).toBe(true)
    expect(t.confere()).toBe(false)
    expect(t.travado).toBe(true)
    expect(t.estado.livre).toBe(1.5 * GB)
    livre = 2.5 * GB
    expect(t.confere()).toBe(false)
    livre = 4 * GB
    expect(t.confere()).toBe(true)
    expect(chamadas).toEqual(['trava', 'destrava'])
  })
})

describe('the server with an almost full disk', () => {
  const dir = pastaTemporaria('broto-disco-')
  const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
  let livre = 50 * GB
  let app: ReturnType<typeof criaApp>
  let cookie = ''
  const pede = async (
    metodo: string,
    caminho: string,
    corpo?: unknown,
  ): Promise<{ status: number; dados: Json }> => {
    const r = await app.app.request(caminho, {
      method: metodo,
      headers: { 'content-type': 'application/json', cookie },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    return { status: r.status, dados: await r.json().catch(() => null) }
  }

  beforeAll(async () => {
    app = criaApp({
      disco: () => ({ livre, total: 100 * GB }),
      config: cfg,
      db: new Banco(),
      cifra: await criaCifra('d'.repeat(32)),
    })
  })
  afterAll(() => {
    app.encerra()
    rmSync(dir, { recursive: true, force: true })
  })

  test('locks: the engine stops, what writes returns 507 with the reason, reading goes on and health says so', async () => {
    const r = await pede('POST', '/api/account/signup', {
      nome: 'Ana',
      email: 'ana@ex.com',
      senha: '12345678',
    })
    expect(r.status).toBe(201)
    const ws = r.dados.workspaces[0].id
    livre = 1.2 * GB
    expect(app.travaDeDisco.confere()).toBe(true)
    expect(app.motor.travado).not.toBeNull()

    const grava = await pede('POST', `/api/w/${ws}/tasks`, { titulo: 'nova' })
    expect(grava.status).toBe(507)
    expect(grava.dados.codigo).toBe('disco_cheio')
    expect(grava.dados.erro).toContain('quase cheio')
    expect(grava.dados.disco.travado).toBe(true)

    expect((await pede('GET', `/api/w/${ws}/tasks`)).status).toBe(200)
    expect((await pede('GET', '/api/health')).dados.disco).toEqual({ travado: true })
    // o porquê fica no registro do workspace
    const eventos = (await pede('GET', `/api/w/${ws}/audit`)).dados
    expect(JSON.stringify(eventos)).toContain('servidor.disco_travado')
  })

  test('with space back, it unlocks by itself and what writes passes again', async () => {
    livre = 2.5 * GB
    expect(app.travaDeDisco.confere()).toBe(false)
    livre = 3.5 * GB
    expect(app.travaDeDisco.confere()).toBe(true)
    expect(app.motor.travado).toBeNull()
    expect((await pede('GET', '/api/health')).dados.disco).toEqual({ travado: false })
  })
})

describe('the server without the disk reading', () => {
  test('does not lock by the disk of the machine running the test', async () => {
    const dir = pastaTemporaria('broto-disco-sem-')
    const app = criaApp({
      config: config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' }),
      db: new Banco(),
      cifra: await criaCifra('e'.repeat(32)),
    })
    expect(app.travaDeDisco.confere()).toBe(false)
    expect(app.travaDeDisco.estado.livre).toBeNull()
    const r = await app.app.request('/api/account/signup', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nome: 'Bia', email: 'bia@ex.com', senha: '12345678' }),
    })
    expect(r.status).toBe(201)
    app.encerra()
    rmSync(dir, { recursive: true, force: true })
  })
})
