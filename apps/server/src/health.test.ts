import { afterAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import type { InboxHealthServer } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'
import { buildHealth, compareVersion, type HealthInput, registerVersion } from './health'

const DAY = 86_400_000
const base: HealthInput = {
  versao: '0.2.0',
  canal: 'estavel',
  publicUrl: 'https://broto.exemplo.com',
  versaoRegistrada: { atual: '0.2.0', anterior: '0.1.0', voltou: false, desde: 1 },
  copia: { em: 1_000_000, destino: '/dados/copia.db' },
  disco: { livre: 50 * 1024 ** 3, total: 100 * 1024 ** 3 },
  maquinas: [],
  agora: 1_000_000 + DAY,
}
const line = (s: InboxHealthServer, id: string) => s.linhas.find((l) => l.id === id)

describe('buildHealth', () => {
  test('all good: all ok and no action', () => {
    const s = buildHealth(base)
    expect(s.estado).toBe('ok')
    expect(s.linhas.every((l) => l.acao === null)).toBe(true)
  })

  test('HTTP on a public address is a problem; local and https are ok', () => {
    expect(line(buildHealth({ ...base, publicUrl: 'http://broto.exemplo.com' }), 'https')).toMatchObject({
      estado: 'problema',
      acao: { id: 'https' },
    })
    expect(line(buildHealth({ ...base, publicUrl: 'http://localhost:3000' }), 'https')?.estado).toBe('ok')
  })

  test('backup: never made is attention, old is attention and very old is a problem', () => {
    expect(line(buildHealth({ ...base, copia: null }), 'copia')).toMatchObject({
      estado: 'atencao',
      acao: { id: 'copiar', rotulo: 'Back up now' },
    })
    expect(line(buildHealth({ ...base, agora: base.agora + 4 * DAY }), 'copia')?.estado).toBe('atencao')
    expect(line(buildHealth({ ...base, agora: base.agora + 9 * DAY }), 'copia')?.estado).toBe('problema')
  })

  test('disk: little space becomes attention and then a problem', () => {
    const gb = 1024 ** 3
    expect(line(buildHealth({ ...base, disco: { livre: 10 * gb, total: 100 * gb } }), 'disco')?.estado).toBe(
      'atencao',
    )
    expect(line(buildHealth({ ...base, disco: { livre: 3 * gb, total: 100 * gb } }), 'disco')?.estado).toBe(
      'problema',
    )
    expect(line(buildHealth({ ...base, disco: null }), 'disco')?.estado).toBe('atencao')
    expect(line(buildHealth({ ...base, disco: { livre: 25 * gb, total: 100 * gb } }), 'disco')?.uso).toBe(
      0.75,
    )
    expect(line(buildHealth({ ...base, disco: null }), 'disco')?.uso).toBeUndefined()
  })

  test('an update that rolled back is a problem', () => {
    const s = buildHealth({
      ...base,
      versaoRegistrada: { atual: '0.1.0', anterior: '0.2.0', voltou: true, desde: 1 },
    })
    expect(line(s, 'atualizacao')?.estado).toBe('problema')
    expect(s.estado).toBe('problema')
  })

  test('machines: connected on the same version ok; different version and off attention; error problem', () => {
    const m = (id: string, state: 'connected' | 'disconnected' | 'error', version = '0.2.0') => ({
      id,
      nome: id,
      estado: state,
      erro: state === 'error' ? 'sem sinal' : null,
      ultimoSinal: null,
      sistema: {
        so: 'linux',
        host: 'h',
        cpus: 2,
        memoriaMb: 1,
        tela: false,
        navegador: false,
        versao: version,
      },
    })
    const s = buildHealth({
      ...base,
      maquinas: [m('a', 'connected'), m('b', 'connected', '0.1.0'), m('c', 'disconnected'), m('d', 'error')],
    })
    expect(['a', 'b', 'c', 'd'].map((i) => line(s, `maquina:${i}`)?.estado)).toEqual([
      'ok',
      'atencao',
      'atencao',
      'problema',
    ])
  })
})

test('comparaVersao', () => {
  expect(compareVersion('0.2.0', '0.10.0')).toBe(-1)
  expect(compareVersion('1.0.0', '1.0.0')).toBe(0)
  expect(compareVersion('1.0.1', '1.0.0-beta')).toBe(1)
})

test('registerVersion keeps the previous one, marks the return and does not repeat', () => {
  const db = new Db()
  expect(registerVersion(db, '0.2.0', 10)).toMatchObject({ anterior: null, voltou: false })
  expect(registerVersion(db, '0.2.0', 20).desde).toBe(10)
  expect(registerVersion(db, '0.3.0', 30)).toMatchObject({ anterior: '0.2.0', voltou: false, desde: 30 })
  expect(registerVersion(db, '0.2.0', 40)).toMatchObject({ anterior: '0.3.0', voltou: true })
  db.close()
})

describe('rota /servidor/saude', () => {
  const dir = temporaryFolder('broto-saude-')
  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  async function boot(extra: Record<string, string> = {}) {
    const cfg = config({
      DATA_DIR: dir,
      OLLAMA_URL: 'http://127.0.0.1:1',
      APP_TOKEN: 'a'.repeat(40),
      CADASTRO_ABERTO: 'true',
      ...extra,
    })
    const r = createApp({
      disco: () => ({ livre: 50 * 1024 ** 3, total: 100 * 1024 ** 3 }),
      config: cfg,
      db: new Db(),
      cifra: await createCipher('s'.repeat(32)),
    })
    const request = (path: string, o: { corpo?: unknown; cookie?: string; metodo?: string } = {}) =>
      r.app.request(path, {
        method: o.metodo ?? (o.corpo ? 'POST' : 'GET'),
        headers: { 'content-type': 'application/json', ...(o.cookie ? { cookie: o.cookie } : {}) },
        ...(o.corpo ? { body: JSON.stringify(o.corpo) } : {}),
      })
    const cadastra = async (email: string, invite?: string) => {
      const x = await request('/api/account/signup', {
        corpo: { nome: 'Pessoa', email, senha: 'senha-bem-longa-1', ...(invite ? { convite: invite } : {}) },
      })
      return {
        cookie: (x.headers.get('set-cookie') ?? '').split(';')[0] as string,
        ws: ((await x.json()) as { workspaces: { id: string }[] }).workspaces[0]?.id as string,
      }
    }
    return { ...r, pede: request, cadastra }
  }

  test('no login 401; the owner sees the lines; member without settings gets 403', async () => {
    const s = await boot()
    expect((await s.pede('/api/w/x/server/health')).status).toBe(401)
    const owner = await s.cadastra('dona@x.com')
    const r = await s.pede(`/api/w/${owner.ws}/server/health`, { cookie: owner.cookie })
    expect(r.status).toBe(200)
    const j = (await r.json()) as InboxHealthServer
    expect(j.linhas.map((l) => l.id)).toEqual(
      expect.arrayContaining(['versao', 'atualizacao', 'copia', 'https', 'disco']),
    )

    const cv = await s.pede(`/api/w/${owner.ws}/invites`, {
      cookie: owner.cookie,
      corpo: { email: 'm@x.com', cargo: 'membro' },
    })
    const token = ((await cv.json()) as { link: string }).link.split('/convite/')[1]
    const member = await s.cadastra('m@x.com', token)
    expect((await s.pede(`/api/w/${owner.ws}/server/health`, { cookie: member.cookie })).status).toBe(403)
    s.encerra()
  }, 30_000)

  test('problem (public HTTP) lands in the owner inbox and health brings the machine', async () => {
    const s = await boot({ PUBLIC_URL: 'http://broto.exemplo.com' })
    const owner = await s.cadastra('dona2@x.com')
    const cx = (await (await s.pede(`/api/w/${owner.ws}/inbox`, { cookie: owner.cookie })).json()) as {
      itens: { tipo: string; titulo: string; alvo: { tela: string } }[]
    }
    const item = cx.itens.find((i) => i.tipo === 'servidor')
    expect(item?.titulo).toBe('Servidor: HTTPS')
    expect(item?.alvo).toEqual({ tela: 'servidor' })
    const h = (await (await s.pede('/api/health')).json()) as { maquina: { so: string } }
    expect(typeof h.maquina.so).toBe('string')
    s.encerra()
  }, 30_000)
})
