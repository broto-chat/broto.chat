import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-escala-srv-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
let app: ReturnType<typeof createApp>

beforeAll(async () => {
  app = createApp({ config: cfg, db: new Db(), cifra: await createCipher('e'.repeat(32)) })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

const navegador = () => {
  let cookie = ''
  return async (metodo: string, caminho: string, corpo?: unknown) => {
    const r = await app.app.request(caminho, {
      method: metodo,
      headers: { 'content-type': 'application/json', cookie },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    const tipo = r.headers.get('content-type') ?? ''
    return { status: r.status, dados: (tipo.includes('json') ? await r.json() : await r.text()) as Json }
  }
}

const N = 20
const donos = Array.from({ length: N }, () => navegador())
const ids: string[] = []

describe('scale: several workspaces at the same time', () => {
  test(`${N} simultaneous signups create ${N} separate workspaces`, async () => {
    const t0 = performance.now()
    const rs = await Promise.all(
      donos.map((d, i) =>
        d('POST', '/api/account/signup', {
          nome: `Pessoa ${i}`,
          email: `p${i}@escala.com`,
          senha: '12345678',
        }),
      ),
    )
    const ms = Math.round(performance.now() - t0)
    for (const r of rs) {
      expect(r.status).toBe(201)
      ids.push(r.dados.workspaces[0].id)
    }
    expect(new Set(ids).size).toBe(N)
    console.log(`[scale] ${N} simultaneous signups: ${ms} ms`)
  })

  test('nobody reads or writes in the others workspace', async () => {
    const rotas = [
      '/',
      '/pessoas',
      '/agentes',
      '/caixa',
      '/tarefas',
      '/rotinas',
      '/wiki',
      '/cofre',
      '/maquinas',
      '/auditoria',
      '/execucoes',
      '/aprovacoes',
      '/exportar',
    ]
    const pedidos: Promise<{ rota: string; status: number }>[] = []
    donos.forEach((dono, i) => {
      const alheio = ids[(i + 1) % N]
      for (const r of rotas) {
        pedidos.push(dono('GET', `/api/w/${alheio}${r}`).then((x) => ({ rota: r, status: x.status })))
      }
      pedidos.push(
        dono('POST', `/api/w/${alheio}/invites`, { email: 'x@escala.com' }).then((x) => ({
          rota: 'convites',
          status: x.status,
        })),
      )
    })
    const res = await Promise.all(pedidos)
    const vazou = res.filter((x) => x.status < 400)
    expect(vazou).toEqual([])
  })

  test('each person keeps reading their own workspace under load', async () => {
    const t0 = performance.now()
    const rodadas = 5
    const rs = await Promise.all(
      Array.from({ length: rodadas }, () => donos.map((d, i) => d('GET', `/api/w/${ids[i]}/agents`))).flat(),
    )
    const ms = Math.round(performance.now() - t0)
    expect(rs.every((r) => r.status === 200)).toBe(true)
    console.log(`[escala] ${rs.length} leituras simultâneas de /agentes: ${ms} ms`)
  })

  test('session without a cookie does not enter any workspace', async () => {
    const anonimo = navegador()
    const rs = await Promise.all(ids.map((id) => anonimo('GET', `/api/w/${id}/agents`)))
    expect(rs.every((r) => r.status === 401 || r.status === 403)).toBe(true)
  })
})
