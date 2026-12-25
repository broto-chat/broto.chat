import { afterAll, beforeAll, describe, expect, setSystemTime, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-escopo-')
const db = new Db()
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
let app: ReturnType<typeof createApp>
let cookie = ''
let ws = ''
let dm = ''
let seiva = ''

beforeAll(async () => {
  app = createApp({ config: cfg, db, cifra: await createCipher('x'.repeat(32)) })
  const r = await request('POST', '/api/account/signup', {
    nome: 'Ana',
    email: 'ana@ex.com',
    senha: '12345678',
  })
  ws = r.dados.workspaces[0].id
  const w = await request('GET', `/api/w/${ws}`)
  const d = w.dados.conversas.find((c: { tipo: string }) => c.tipo === 'direct')
  dm = d.id
  seiva = d.agenteId
})
afterAll(() => {
  setSystemTime()
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste
type Json = any
async function request(
  method: string,
  path: string,
  body?: unknown,
): Promise<{ status: number; dados: Json }> {
  const r = await app.app.request(path, {
    method: method,
    headers: { 'content-type': 'application/json', cookie },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const sc = r.headers.get('set-cookie')
  if (sc) cookie = sc.split(';')[0] ?? ''
  return { status: r.status, dados: await r.json().catch(() => null) }
}

const web = (e: Json) => [...e.pode, ...e.naoPode].find((x: { grupo: string }) => x.grupo === 'web')
const scope = async () => (await request('GET', `/api/w/${ws}/conversations/${dm}/scope`)).dados[0].escopo

describe('visible scope of the Conversation (#294)', () => {
  test('shows the effective scope, with a reason on each cannot', async () => {
    const e = await scope()
    expect(e.restrito).toBe(false)
    expect(web(e).acesso).toBe('ler')
    const commands = e.naoPode.find((x: { grupo: string }) => x.grupo === 'comandos')
    expect(commands.motivo).toBe('desligado-no-agente')
  })

  test('shows the same access the run has: no machine, no screen', async () => {
    const e = await scope()
    const screen = e.naoPode.find((x: { grupo: string }) => x.grupo === 'computador')
    expect(screen?.acesso).toBe('nenhum')
    expect(screen?.motivo).toBe('sem-maquina')
  })

  test('the default machine of the team counts as a machine', async () => {
    db.updateWorkspace(ws, { ajustes: { maquinaPadraoId: 'mq-team' } })
    const e = await scope()
    db.updateWorkspace(ws, { ajustes: { maquinaPadraoId: null } })
    expect(e.pode.map((x: { grupo: string }) => x.grupo)).toContain('computador')
  })

  test('narrows only in this conversation, leaves a trail and does not widen', async () => {
    const r = await request('POST', `/api/w/${ws}/conversations/${dm}/scope/reduce`, {
      agenteId: seiva,
      grupo: 'web',
      acesso: 'nenhum',
    })
    expect(r.status).toBe(200)
    expect(web(r.dados.escopo)).toMatchObject({
      acesso: 'nenhum',
      motivo: 'tirado-na-conversa',
      doAgente: 'ler',
    })
    expect(r.dados.desfazerAte).toBeGreaterThan(Date.now())
    // o agente fora desta conversa continua igual
    const a = (await request('GET', `/api/w/${ws}`)).dados.agentes.find((x: { id: string }) => x.id === seiva)
    expect(a.acessos.web ?? 'ler').toBe('ler')
    const trace = JSON.stringify((await request('GET', `/api/w/${ws}/audit`)).dados)
    expect(trace).toContain('conversa.escopo.reduzido')
    // ampliar por esta rota é recusado
    const amplia = await request('POST', `/api/w/${ws}/conversations/${dm}/scope/reduce`, {
      agenteId: seiva,
      grupo: 'web',
      acesso: 'ler',
    })
    expect(amplia.status).toBe(400)
  })

  test('undo goes back to the previous one only once', async () => {
    const d = await request('POST', `/api/w/${ws}/conversations/${dm}/scope/undo`, {
      agenteId: seiva,
      grupo: 'web',
    })
    expect(d.status).toBe(200)
    expect(web(d.dados.escopo).acesso).toBe('ler')
    const other = await request('POST', `/api/w/${ws}/conversations/${dm}/scope/undo`, {
      agenteId: seiva,
      grupo: 'web',
    })
    expect(other.status).toBe(409)
  })

  test('after 10 s it no longer undoes', async () => {
    await request('POST', `/api/w/${ws}/conversations/${dm}/scope/reduce`, {
      agenteId: seiva,
      grupo: 'web',
      acesso: 'nenhum',
    })
    setSystemTime(new Date(Date.now() + 11_000))
    const d = await request('POST', `/api/w/${ws}/conversations/${dm}/scope/undo`, {
      agenteId: seiva,
      grupo: 'web',
    })
    setSystemTime()
    expect(d.status).toBe(409)
    expect(web(await scope()).acesso).toBe('nenhum')
  })

  test('outside agent and unknown group are refused', async () => {
    const outside = await request('POST', `/api/w/${ws}/conversations/${dm}/scope/reduce`, {
      agenteId: 'x-fora',
      grupo: 'web',
      acesso: 'nenhum',
    })
    expect(outside.status).toBe(404)
    const group = await request('POST', `/api/w/${ws}/conversations/${dm}/scope/reduce`, {
      agenteId: seiva,
      grupo: 'nada',
      acesso: 'nenhum',
    })
    expect(group.status).toBe(400)
    expect((await request('GET', `/api/w/${ws}/conversations/${dm}/scope?agente=x-fora`)).status).toBe(404)
  })
})
