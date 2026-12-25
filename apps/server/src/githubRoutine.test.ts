/** Rotinas do GitHub: o leitor de eventos, as rotas e o disparo, com o GitHub falso. */

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { type GithubEvent, leEventoGithub } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'
import { GithubWatcher } from './githubWatcher'

setDefaultTimeout(30_000)

// o GitHub falso: uma lista de eventos que cresce, com ETag
let events: unknown[] = []
let etag = 'e0'
const requests: string[] = []
const fake = (async (url: string | URL | Request, init?: RequestInit) => {
  const u = String(url)
  requests.push(u)
  const h = new Headers(init?.headers)
  if (u.endsWith('/repos/time/app'))
    return new Response(JSON.stringify({ default_branch: 'main', private: false }))
  if (u.includes('/repos/time/app/events')) {
    if (h.get('if-none-match') === etag) return new Response(null, { status: 304 })
    return new Response(JSON.stringify(events), { headers: { etag } })
  }
  return new Response('{}', { status: 404 })
}) as typeof fetch

const pr = (id: string, n: number) => ({
  id,
  type: 'PullRequestEvent',
  repo: { name: 'Time/App' },
  payload: {
    action: 'opened',
    number: n,
    pull_request: { number: n, title: `PR ${n}`, html_url: `https://github.com/time/app/pull/${n}` },
  },
})

describe('event reader', () => {
  test('the first read only marks; afterwards it delivers what is new, from oldest to newest', async () => {
    let now = 0
    const entregues: GithubEvent[] = []
    const v = new GithubWatcher({
      busca: fake,
      repos: () => new Map([['ws1', new Set(['time/app'])]]),
      token: async () => 'tok',
      entrega: (_ws, e) => void entregues.push(e),
      agora: () => now,
    })
    events = [pr('100', 1)]
    await v.step()
    expect(entregues).toEqual([])
    // antes do intervalo, não lê de novo
    events = [pr('102', 3), pr('101', 2), pr('100', 1)]
    etag = 'e1'
    await v.step()
    expect(entregues).toEqual([])
    now += 61_000
    await v.step()
    expect(entregues.map((e) => e.chave)).toEqual(['pr.aberto:time/app:2', 'pr.aberto:time/app:3'])
    // nada mudou: 304, nada entregue
    now += 61_000
    await v.step()
    expect(entregues.length).toBe(2)
    expect(requests.every((p) => p.startsWith('https://api.github.com/'))).toBe(true)
  })

  test('repository that does not open leaves the reason for the screen', async () => {
    const v = new GithubWatcher({
      busca: fake,
      repos: () => new Map([['ws1', new Set(['time/sumiu'])]]),
      token: async () => null,
      entrega: () => {},
    })
    await v.step()
    expect(v.state('ws1', 'time/sumiu')?.erro).toContain('private')
  })
})

describe('routes and trigger', () => {
  const dir = temporaryFolder('broto-rotina-github-')
  const database = new Db()
  let app: ReturnType<typeof createApp>
  let cookie = ''
  let ws = ''
  beforeAll(async () => {
    app = createApp({
      config: config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', LIMITE_TENTATIVAS: '1000' }),
      db: database,
      cifra: await createCipher('g'.repeat(32)),
      buscaGithub: fake,
    })
    const r = await app.app.request('http://localhost/api/account/signup', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nome: 'Ana', email: 'ana@rgh.test', senha: 'senha-bem-longa-1' }),
    })
    cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    ws = ((await r.json()) as { workspaces: { id: string }[] }).workspaces[0]?.id ?? ''
  })
  afterAll(() => {
    app.encerra()
    rmSync(dir, { recursive: true, force: true })
  })
  const request = (method: string, path: string, body?: unknown) =>
    app.app.request(`http://localhost/api/w/${ws}${path}`, {
      method: method,
      headers: { cookie, 'content-type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })

  test('creates the routine with the filter, refuses what is invalid and fires once per fact', async () => {
    const [agent] = database.agents(ws)
    if (!agent) throw new Error('sem agente')
    const base = { agenteId: agent.id, nome: 'Revisar PR', gatilho: 'github', instrucao: 'Revise o PR.' }
    expect(
      (await request('POST', '/routines', { ...base, evento: 'pr.inventado', repo: 'time/app' })).status,
    ).toBe(400)
    expect(
      (await request('POST', '/routines', { ...base, evento: 'pr.aberto', repo: 'nao repo' })).status,
    ).toBe(400)
    const r = (await (
      await request('POST', '/routines', { ...base, evento: 'pr.aberto', repo: 'Time/App' })
    ).json()) as {
      id: string
      quando: string
      descricao: string
      proximaEm: number | null
    }
    expect(r.quando).toBe('github:pr.aberto@time/app')
    expect(r.descricao).toBe('quando houver PR aberto em time/app')
    expect(r.proximaEm).toBeNull()
    expect((await request('PATCH', `/routines/${r.id}`, { quando: '0 9 * * *' })).status).toBe(400)

    // a primeira leitura marca; o PR novo entra; o mesmo PR de novo não entra de novo
    events = [pr('200', 10)]
    etag = 'x1'
    await app.vigiaGithub.step()
    const before = database.runs(ws, { rotinaId: r.id, limite: 10 }).length
    const ev = await import('@broto/types').then((t) =>
      t.leEventoGithub('PullRequestEvent', pr('201', 11).payload, 'time/app'),
    )
    if (!ev) throw new Error('sem evento')
    const routine = database.routine(r.id)
    if (!routine) throw new Error('sem rotina')
    const um = app.motor.fireRoutine(routine, ev.resumo, ev.chave, true, `${routine.nome} · ${ev.chave}`)
    const two = app.motor.fireRoutine(routine, ev.resumo, ev.chave, true, `${routine.nome} · ${ev.chave}`)
    expect(um?.novo).toBe(true)
    expect(two?.novo).toBe(false)
    expect(before).toBe(0)
  })

  test('only the agent with GitHub access gets what the server reads; the list says why', async () => {
    const [agent] = database.agents(ws)
    if (!agent) throw new Error('sem agente')
    const r = (await (
      await request('POST', '/routines', {
        agenteId: agent.id,
        nome: 'Sem acesso',
        gatilho: 'github',
        instrucao: 'Revise.',
        evento: 'pr.aberto',
        repo: 'time/app',
      })
    ).json()) as { id: string }
    const notice = async () =>
      ((await (await request('GET', '/routines')).json()) as { id: string; aviso?: string }[]).find(
        (x) => x.id === r.id,
      )?.aviso ?? ''
    const fact = (n: number) => {
      const e = leEventoGithub('PullRequestEvent', pr(`9${n}`, n).payload, 'time/app')
      if (!e) throw new Error('sem evento')
      return e
    }
    const ran = async () => {
      await app.motor.idle()
      return database.runs(ws, { rotinaId: r.id, limite: 100 }).length
    }

    // sem acesso: o webhook não dispara e o leitor nem busca o repositório
    app.entregaGithub(ws, fact(50))
    expect(await ran()).toBe(0)
    const read = requests.length
    await app.vigiaGithub.step()
    expect(requests.length).toBe(read)
    expect(await notice()).toBe('the agent has no access to GitHub')

    // com leitura numa conexão oficial do GitHub: dispara, e o repositório público leva aviso
    const c = database.createConnection({
      workspaceId: ws,
      app: 'github',
      nome: 'GitHub',
      slug: 'gh',
      transporte: 'http',
      url: 'https://api.githubcopilot.com/mcp/',
      args: [],
      autenticacao: 'token',
    })
    database.updateConnection(c.id, { estado: 'connected' })
    database.updateAgent(agent.id, { acessos: { ...agent.acessos, [`app:${c.id}`]: 'read' } })
    app.entregaGithub(ws, fact(51))
    expect(await ran()).toBe(1)
    await app.vigiaGithub.step()
    expect(await notice()).toContain('public repository')

    // passou do teto por hora: o resto fica de fora e a lista conta
    for (let n = 60; n < 90; n++) app.entregaGithub(ws, fact(n))
    expect(await notice()).toContain('went over 20 triggers per hour')
  })
})
