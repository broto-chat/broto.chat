import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'
import { DISK_LOCK, DISK_UNLOCK, DiskLock, passLocked, shouldLock } from './diskLock'

// 17/12/2026: com 14 agentes testando e montando no mesmo Mac, o disco caiu de 5 GB para 2 GB em
// 15 minutos, o banco passou a dar "disk I/O error" e o servidor caiu e voltou no meio do trabalho.

const GB = 1024 ** 3
// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

describe('when to lock', () => {
  test('locks below 2 GB, and only unlocks at 3 GB: at the edge it does not flip on and off', () => {
    expect(shouldLock(5 * GB, false)).toBe(false)
    expect(shouldLock(DISK_LOCK + 1, false)).toBe(false)
    expect(shouldLock(DISK_LOCK - 1, false)).toBe(true)
    expect(shouldLock(2.5 * GB, true)).toBe(true)
    expect(shouldLock(DISK_UNLOCK - 1, true)).toBe(true)
    expect(shouldLock(DISK_UNLOCK, true)).toBe(false)
  })

  test('without a disk reading, nothing changes', () => {
    expect(shouldLock(null, false)).toBe(false)
    expect(shouldLock(null, true)).toBe(true)
    expect(shouldLock(Number.NaN, true)).toBe(true)
  })

  test('locked, reading, deleting, signing in, signing out and freeing space still pass; the rest that writes, no', () => {
    expect(passLocked('GET', '/api/w/x/conversations')).toBe(true)
    expect(passLocked('DELETE', '/api/w/x/deliveries/1')).toBe(true)
    expect(passLocked('POST', '/api/account/sign-in')).toBe(true)
    expect(passLocked('POST', '/api/account/sign-out')).toBe(true)
    expect(passLocked('POST', '/api/server/disk/old-backups')).toBe(true)
    expect(passLocked('POST', '/api/w/x/conversations/c/messages')).toBe(false)
    expect(passLocked('PATCH', '/api/w/x/tasks/t')).toBe(false)
    expect(passLocked('PUT', '/api/w/x/ajustes')).toBe(false)
  })

  test('the class calls lock and unlock only once per pass', () => {
    let free = 10 * GB
    const calls: string[] = []
    const t = new DiskLock({
      ler: () => ({ livre: free, total: 100 * GB }),
      aoTravar: () => calls.push('trava'),
      aoDestravar: () => calls.push('destrava'),
    })
    expect(t.check()).toBe(false)
    free = 1.5 * GB
    expect(t.check()).toBe(true)
    expect(t.check()).toBe(false)
    expect(t.travado).toBe(true)
    expect(t.estado.livre).toBe(1.5 * GB)
    free = 2.5 * GB
    expect(t.check()).toBe(false)
    free = 4 * GB
    expect(t.check()).toBe(true)
    expect(calls).toEqual(['trava', 'destrava'])
  })
})

describe('the server with an almost full disk', () => {
  const dir = temporaryFolder('broto-disco-')
  const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
  let free = 50 * GB
  let app: ReturnType<typeof createApp>
  let cookie = ''
  const request = async (
    method: string,
    path: string,
    body?: unknown,
  ): Promise<{ status: number; dados: Json }> => {
    const r = await app.app.request(path, {
      method: method,
      headers: { 'content-type': 'application/json', cookie },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    return { status: r.status, dados: await r.json().catch(() => null) }
  }

  beforeAll(async () => {
    app = createApp({
      disco: () => ({ livre: free, total: 100 * GB }),
      config: cfg,
      db: new Db(),
      cifra: await createCipher('d'.repeat(32)),
    })
  })
  afterAll(() => {
    app.encerra()
    rmSync(dir, { recursive: true, force: true })
  })

  test('locks: the engine stops, what writes returns 507 with the reason, reading goes on and health says so', async () => {
    const r = await request('POST', '/api/account/signup', {
      nome: 'Ana',
      email: 'ana@ex.com',
      senha: '12345678',
    })
    expect(r.status).toBe(201)
    const ws = r.dados.workspaces[0].id
    free = 1.2 * GB
    expect(app.travaDeDisco.check()).toBe(true)
    expect(app.motor.travado).not.toBeNull()

    const record = await request('POST', `/api/w/${ws}/tasks`, { titulo: 'nova' })
    expect(record.status).toBe(507)
    expect(record.dados.codigo).toBe('disco_cheio')
    expect(record.dados.erro).toContain('quase cheio')
    expect(record.dados.disco.travado).toBe(true)

    expect((await request('GET', `/api/w/${ws}/tasks`)).status).toBe(200)
    expect((await request('GET', '/api/health')).dados.disco).toEqual({ travado: true })
    // o porquê fica no registro do workspace
    const events = (await request('GET', `/api/w/${ws}/audit`)).dados
    expect(JSON.stringify(events)).toContain('servidor.disco_travado')
  })

  test('with space back, it unlocks by itself and what writes passes again', async () => {
    free = 2.5 * GB
    expect(app.travaDeDisco.check()).toBe(false)
    free = 3.5 * GB
    expect(app.travaDeDisco.check()).toBe(true)
    expect(app.motor.travado).toBeNull()
    expect((await request('GET', '/api/health')).dados.disco).toEqual({ travado: false })
  })
})

describe('the server without the disk reading', () => {
  test('does not lock by the disk of the machine running the test', async () => {
    const dir = temporaryFolder('broto-disco-sem-')
    const app = createApp({
      config: config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' }),
      db: new Db(),
      cifra: await createCipher('e'.repeat(32)),
    })
    expect(app.travaDeDisco.check()).toBe(false)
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
