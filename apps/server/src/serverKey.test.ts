import { afterEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

setDefaultTimeout(30_000)

const realFetch = globalThis.fetch
const closers: (() => void)[] = []
afterEach(() => {
  globalThis.fetch = realFetch
  for (const close of closers.splice(0)) close()
})

async function twoTeams(env: Record<string, string>) {
  const dir = temporaryFolder('broto-server-key-')
  const db = new Db()
  const app = createApp({
    config: config({
      DATA_DIR: dir,
      OLLAMA_URL: 'http://127.0.0.1:1',
      PUBLIC_URL: 'http://broto.test',
      CADASTRO_ABERTO: 'true',
      CLAUDE_BIN: '/nonexistent',
      ...env,
    }),
    db,
    cifra: await createCipher('s'.repeat(32)),
  })
  closers.push(() => {
    app.encerra()
    rmSync(dir, { recursive: true, force: true })
  })
  const sent: { url: string; auth: string }[] = []
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const h = new Headers(init?.headers)
    sent.push({ url: String(url), auth: h.get('x-api-key') ?? h.get('authorization') ?? '' })
    return new Response('{}', { status: 400 })
  }) as typeof fetch
  const signup = async (email: string) => {
    const r = await app.app.request('/api/account/signup', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nome: 'Person', email, senha: 'senha-bem-longa-1' }),
    })
    expect(r.status).toBe(201)
    const cookie = r.headers.get('set-cookie')?.split(';')[0] ?? ''
    const ws = ((await r.json()) as { workspaces: { id: string }[] }).workspaces[0]?.id ?? ''
    const call = async (method: string, path: string, body?: unknown) => {
      const res = await app.app.request(`/api/w/${ws}${path}`, {
        method,
        headers: { 'content-type': 'application/json', cookie },
        ...(body ? { body: JSON.stringify(body) } : {}),
      })
      return (await res.json()) as Record<string, never>
    }
    const personId = db.members(ws)[0]?.id ?? ''
    const run = async (provider: 'anthropic' | 'openai') => {
      const agent = db.createAgent(ws, {
        nome: 'Rui',
        funcao: '',
        cor: 'turquoise',
        instrucoes: '',
        provedor: provider,
        modelo: 'm',
      })
      sent.length = 0
      const error = await app.motor
        .provider(agent)
        .responde({
          sistema: '',
          turnos: [{ papel: 'usuario', texto: 'hi' }],
          ferramentas: [],
          modelo: 'm',
          esforco: 'medium',
          pasta: dir,
        })
        .then(() => null)
        .catch((e) => e as { codigo?: string })
      return { codigo: error?.codigo, sent: [...sent] }
    }
    const dictate = async () => {
      sent.length = 0
      await app.app.request(`/api/w/${ws}/voice/transcribe`, {
        method: 'POST',
        headers: { 'content-type': 'audio/wav', cookie },
        body: new Uint8Array([1, 2, 3]),
      })
      return { sent: [...sent] }
    }
    const join = async (team: string) => {
      db.addMember(team, personId, 'admin')
      return (method: string, path: string, body?: unknown) =>
        app.app.request(`/api/w/${team}${path}`, {
          method,
          headers: { 'content-type': 'application/json', cookie },
          ...(body ? { body: JSON.stringify(body) } : {}),
        })
    }
    return { ws, call, run, dictate, join, first: db.agents(ws)[0] }
  }
  return { owner: await signup('owner@key.test'), outsider: await signup('outsider@key.test') }
}

const keys = { ANTHROPIC_API_KEY: 'sk-ant-server', OPENAI_API_KEY: 'sk-oa-server' }
const used = (r: { sent: { auth: string }[] }) => r.sent.map((s) => s.auth).join(' ')

describe('AI keys from the server environment', () => {
  test("only the server owner's team uses them", async () => {
    const { owner, outsider } = await twoTeams(keys)
    for (const provider of ['anthropic', 'openai'] as const) {
      const out = await outsider.run(provider)
      expect(out.codigo).toBe('sem_conta')
      expect(out.sent).toEqual([])
      expect(used(await owner.run(provider))).toContain('server')
    }
  })

  test('another team is not told the key exists, nor given an agent that uses it', async () => {
    const { owner, outsider } = await twoTeams(keys)
    expect(owner.first?.provedor).toBe('anthropic')
    expect(outsider.first?.provedor).toBe('demo')
    for (const [team, has] of [
      [owner, true],
      [outsider, false],
    ] as const) {
      const p = (await team.call('GET', '/providers')) as unknown as {
        segredos: { nome: string; noAmbiente: boolean }[]
      }
      for (const name of Object.keys(keys))
        expect(p.segredos.find((s) => s.nome === name)?.noAmbiente).toBe(has)
      const voice = (await team.call('GET', '/voice')) as unknown as { transcreve: boolean }
      expect(voice.transcreve).toBe(has)
    }
  })

  test('the server key never goes to an address another team chose', async () => {
    const { outsider } = await twoTeams(keys)
    await outsider.call('PUT', '/secrets/OPENAI_BASE_URL', { valor: 'http://1.1.1.1/v1' })
    const out = await outsider.run('openai')
    expect(used(out)).not.toContain('server')
  })

  test('an admin who is not the server owner cannot send the server key elsewhere', async () => {
    const { owner, outsider } = await twoTeams(keys)
    const admin = await outsider.join(owner.ws)
    const saved = await admin('PUT', '/secrets/OPENAI_BASE_URL', { valor: 'http://1.1.1.1/v1' })
    expect(saved.status).toBe(200)
    expect(used(await owner.run('openai'))).not.toContain('server')
  })

  test('the server voice key stays with the server address', async () => {
    const { owner } = await twoTeams({ VOZ_API_KEY: 'voice-of-server' })
    await owner.call('PUT', '/secrets/VOZ_URL', { valor: 'http://1.1.1.1/v1' })
    const p = (await owner.call('GET', '/providers')) as unknown as {
      segredos: { nome: string; noAmbiente: boolean }[]
    }
    expect(p.segredos.find((s) => s.nome === 'VOZ_API_KEY')?.noAmbiente).toBe(false)
  })

  test('a voice address chosen in the voice settings never receives the server key', async () => {
    const { owner, outsider } = await twoTeams({ VOZ_API_KEY: 'voice-of-server' })
    const admin = await outsider.join(owner.ws)
    for (const engine of [
      { tipo: 'chave', provedor: 'outro', url: 'http://1.1.1.1/v1', modelo: 'm' },
      { tipo: 'chave', provedor: 'groq', modelo: 'm' },
    ]) {
      expect((await admin('PUT', '/voice', { motor: engine })).status).toBe(200)
      expect(used(await owner.dictate())).not.toContain('server')
    }
  })

  test('the server voice key is used with the server address, chosen or not', async () => {
    const { owner } = await twoTeams({ VOZ_API_KEY: 'voice-of-server', VOZ_URL: 'http://1.1.1.1/v1' })
    expect((await owner.dictate()).sent[0]?.auth).toContain('server')
    const engine = { tipo: 'chave', provedor: 'outro', url: 'http://1.1.1.1/v1/', modelo: 'm' }
    await owner.call('PUT', '/voice', { motor: engine })
    expect((await owner.dictate()).sent[0]?.auth).toContain('server')
  })

  test('the default voice address receives the server key when the server sets none', async () => {
    const { owner } = await twoTeams({ VOZ_API_KEY: 'voice-of-server' })
    await owner.call('PUT', '/voice', { motor: { tipo: 'chave', provedor: 'openai', modelo: 'm' } })
    const out = await owner.dictate()
    expect(out.sent[0]?.url).toStartWith('https://api.openai.com/v1/')
    expect(out.sent[0]?.auth).toContain('server')
  })

  test('a team with its own voice key sends it where it chose', async () => {
    const { owner } = await twoTeams({ VOZ_API_KEY: 'voice-of-server' })
    const engine = { tipo: 'chave', provedor: 'groq', modelo: 'm' }
    await owner.call('PUT', '/voice', { motor: engine, chave: 'value-of-team' })
    const out = await owner.dictate()
    expect(out.sent[0]?.url).toStartWith('https://api.groq.com/')
    expect(used(out)).toContain('value-of-team')
  })

  test('a team with its own key and address still uses them', async () => {
    const { owner } = await twoTeams(keys)
    await owner.call('PUT', '/secrets/OPENAI_BASE_URL', { valor: 'http://1.1.1.1/v1' })
    await owner.call('PUT', '/secrets/OPENAI_API_KEY', { valor: 'value-of-team' })
    const out = await owner.run('openai')
    expect(used(out)).toContain('value-of-team')
    expect(out.sent[0]?.url).toStartWith('http://1.1.1.1/')
  })

  test('with a paid address on the server, another team without a key is asked to connect one', async () => {
    const { owner, outsider } = await twoTeams({ ...keys, OPENAI_BASE_URL: 'https://openrouter.ai/api/v1' })
    const out = await outsider.run('openai')
    expect(out.codigo).toBe('sem_conta')
    expect(out.sent).toEqual([])
    expect(used(await owner.run('openai'))).toContain('server')
  })

  test('a team with its own key still uses it', async () => {
    const { outsider } = await twoTeams(keys)
    await outsider.call('PUT', '/secrets/ANTHROPIC_API_KEY', { valor: 'sk-ant-own' })
    expect(used(await outsider.run('anthropic'))).toBe('sk-ant-own')
  })
})
