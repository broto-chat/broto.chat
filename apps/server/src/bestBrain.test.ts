import { afterEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'
import { LoginsClaude } from './loginClaude'

setDefaultTimeout(30_000)

const closers: (() => void)[] = []
afterEach(() => {
  for (const close of closers.splice(0)) close()
})

async function newTeam(o: { logado: boolean; ollama?: string; env?: Record<string, string> }) {
  const dir = temporaryFolder('broto-melhor-ia-')
  const db = new Db()
  const app = createApp({
    config: config({
      DATA_DIR: dir,
      OLLAMA_URL: o.ollama ?? 'http://127.0.0.1:1',
      PUBLIC_URL: 'http://broto.test',
      CADASTRO_ABERTO: 'true',
      ...o.env,
    }),
    db,
    cifra: await createCipher('s'.repeat(32)),
    loginsClaude: new LoginsClaude({
      dataDir: dir,
      bin: 'claude',
      novoId: () => 'x',
      executa: () => ({
        escreve: () => {},
        mata: () => {},
        saida: () =>
          JSON.stringify(o.logado ? { loggedIn: true, authMethod: 'claude.ai' } : { loggedIn: false }),
        fim: Promise.resolve(o.logado ? 0 : 1),
      }),
    }),
  })
  closers.push(() => {
    app.encerra()
    rmSync(dir, { recursive: true, force: true })
  })
  let cookie = ''
  const post = async (path: string, body: unknown) => {
    const r = await app.app.request(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify(body),
    })
    cookie = r.headers.get('set-cookie')?.split(';')[0] ?? cookie
    expect(r.status).toBe(201)
    return r.json()
  }
  const signup = (await post('/api/account/signup', {
    nome: 'Dona',
    email: 'dona@melhor.test',
    senha: 'senha-bem-longa-1',
  })) as { workspaces: { id: string }[] }
  const ws = signup.workspaces[0]?.id ?? ''
  const create = async (body: Record<string, unknown>) => {
    const r = (await post(`/api/w/${ws}/agents`, body)) as { agente: { id: string } }
    return db.agent(r.agente.id)
  }
  const another = async () => {
    cookie = ''
    const r = (await post('/api/account/signup', {
      nome: 'Visita',
      email: 'visita@melhor.test',
      senha: 'senha-bem-longa-2',
    })) as { workspaces: { id: string }[] }
    const other = r.workspaces[0]?.id ?? ''
    const agent = await post(`/api/w/${other}/agents`, { nome: 'Rui' })
    return [db.agents(other)[0], db.agent((agent as { agente: { id: string } }).agente.id)]
  }
  return { db, ws, create, another, first: db.agents(ws)[0] }
}

const claude = { provedor: 'claude-code', modelo: 'default' }
const demo = { provedor: 'demo', modelo: 'demo' }

describe('the best AI available', () => {
  test('Claude Code signed in on the server and no other account: the new team and the new agent use it', async () => {
    const { first, create } = await newTeam({ logado: true })
    expect(first).toMatchObject(claude)
    expect(await create({ nome: 'Rui' })).toMatchObject(claude)
  })

  test("the server login is not picked for someone else's team", async () => {
    const { another } = await newTeam({ logado: true })
    for (const agent of await another()) expect(agent).toMatchObject(demo)
  })

  test('no Claude Code login and no account: the agents stay in demo', async () => {
    const { first, create } = await newTeam({ logado: false })
    expect(first).toMatchObject(demo)
    expect(await create({ nome: 'Rui' })).toMatchObject(demo)
  })

  test('an Anthropic key comes before the server login', async () => {
    const { first, create } = await newTeam({ logado: true, env: { ANTHROPIC_API_KEY: 'sk-teste' } })
    expect(first?.provedor).toBe('anthropic')
    expect((await create({ nome: 'Rui' }))?.provedor).toBe('anthropic')
  })

  test('the server login comes before a local model, except for a local-only agent', async () => {
    const ollama = Bun.serve({ port: 0, fetch: () => Response.json({ models: [{ name: 'llama3.2' }] }) })
    closers.push(() => void ollama.stop(true))
    const { first, create } = await newTeam({ logado: true, ollama: `http://127.0.0.1:${ollama.port}` })
    expect(first).toMatchObject(claude)
    expect(await create({ nome: 'Rui', somenteLocal: true })).toMatchObject({
      provedor: 'ollama',
      modelo: 'llama3.2',
    })
  })

  test('a Claude account without access does not fall back to the server login', async () => {
    const { db, ws, create } = await newTeam({ logado: true })
    const account = db.createAiAccount({
      workspaceId: ws,
      provedor: 'claude-code',
      apelido: 'Claude',
      email: '',
      plano: 'max',
      ultimos4: '',
      criadoPor: null,
    })
    db.updateAiAccount(account.id, { estado: 'invalid' })
    expect(await create({ nome: 'Rui' })).toMatchObject(demo)
  })

  test('the AI the workspace chose, or the one in the request, is respected', async () => {
    const { db, ws, create } = await newTeam({ logado: true })
    expect(await create({ nome: 'Rui', ...demo })).toMatchObject(demo)
    const chosen = { provedor: 'openai' as const, modelo: 'gpt-5' }
    db.updateWorkspace(ws, { ajustes: { cerebroPadrao: chosen } })
    expect(await create({ nome: 'Bia' })).toMatchObject(chosen)
  })
})
