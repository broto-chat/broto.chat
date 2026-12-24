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
let eventos: unknown[] = []
let etag = 'e0'
const pedidos: string[] = []
const falso = (async (url: string | URL | Request, init?: RequestInit) => {
  const u = String(url)
  pedidos.push(u)
  const h = new Headers(init?.headers)
  if (u.endsWith('/repos/time/app'))
    return new Response(JSON.stringify({ default_branch: 'main', private: false }))
  if (u.includes('/repos/time/app/events')) {
    if (h.get('if-none-match') === etag) return new Response(null, { status: 304 })
    return new Response(JSON.stringify(eventos), { headers: { etag } })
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
    let agora = 0
    const entregues: GithubEvent[] = []
    const v = new GithubWatcher({
      busca: falso,
      repos: () => new Map([['ws1', new Set(['time/app'])]]),
      token: async () => 'tok',
      entrega: (_ws, e) => void entregues.push(e),
      agora: () => agora,
    })
    eventos = [pr('100', 1)]
    await v.step()
    expect(entregues).toEqual([])
    // antes do intervalo, não lê de novo
    eventos = [pr('102', 3), pr('101', 2), pr('100', 1)]
    etag = 'e1'
    await v.step()
    expect(entregues).toEqual([])
    agora += 61_000
    await v.step()
    expect(entregues.map((e) => e.chave)).toEqual(['pr.aberto:time/app:2', 'pr.aberto:time/app:3'])
    // nada mudou: 304, nada entregue
    agora += 61_000
    await v.step()
    expect(entregues.length).toBe(2)
    expect(pedidos.every((p) => p.startsWith('https://api.github.com/'))).toBe(true)
  })

  test('repository that does not open leaves the reason for the screen', async () => {
    const v = new GithubWatcher({
      busca: falso,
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
  const banco = new Db()
  let app: ReturnType<typeof createApp>
  let cookie = ''
  let ws = ''
  beforeAll(async () => {
    app = createApp({
      config: config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', LIMITE_TENTATIVAS: '1000' }),
      db: banco,
      cifra: await createCipher('g'.repeat(32)),
      buscaGithub: falso,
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
  const pede = (metodo: string, caminho: string, corpo?: unknown) =>
    app.app.request(`http://localhost/api/w/${ws}${caminho}`, {
      method: metodo,
      headers: { cookie, 'content-type': 'application/json' },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    })

  test('creates the routine with the filter, refuses what is invalid and fires once per fact', async () => {
    const [agente] = banco.agents(ws)
    if (!agente) throw new Error('sem agente')
    const base = { agenteId: agente.id, nome: 'Revisar PR', gatilho: 'github', instrucao: 'Revise o PR.' }
    expect(
      (await pede('POST', '/routines', { ...base, evento: 'pr.inventado', repo: 'time/app' })).status,
    ).toBe(400)
    expect((await pede('POST', '/routines', { ...base, evento: 'pr.aberto', repo: 'nao repo' })).status).toBe(
      400,
    )
    const r = (await (
      await pede('POST', '/routines', { ...base, evento: 'pr.aberto', repo: 'Time/App' })
    ).json()) as {
      id: string
      quando: string
      descricao: string
      proximaEm: number | null
    }
    expect(r.quando).toBe('github:pr.aberto@time/app')
    expect(r.descricao).toBe('on PR opened in time/app')
    expect(r.proximaEm).toBeNull()
    expect((await pede('PATCH', `/routines/${r.id}`, { quando: '0 9 * * *' })).status).toBe(400)

    // a primeira leitura marca; o PR novo entra; o mesmo PR de novo não entra de novo
    eventos = [pr('200', 10)]
    etag = 'x1'
    await app.vigiaGithub.step()
    const antes = banco.runs(ws, { rotinaId: r.id, limite: 10 }).length
    const ev = await import('@broto/types').then((t) =>
      t.leEventoGithub('PullRequestEvent', pr('201', 11).payload, 'time/app'),
    )
    if (!ev) throw new Error('sem evento')
    const rotina = banco.routine(r.id)
    if (!rotina) throw new Error('sem rotina')
    const um = app.motor.fireRoutine(rotina, ev.resumo, ev.chave, true, `${rotina.nome} · ${ev.chave}`)
    const dois = app.motor.fireRoutine(rotina, ev.resumo, ev.chave, true, `${rotina.nome} · ${ev.chave}`)
    expect(um?.novo).toBe(true)
    expect(dois?.novo).toBe(false)
    expect(antes).toBe(0)
  })

  test('only the agent with GitHub access gets what the server reads; the list says why', async () => {
    const [agente] = banco.agents(ws)
    if (!agente) throw new Error('sem agente')
    const r = (await (
      await pede('POST', '/routines', {
        agenteId: agente.id,
        nome: 'Sem acesso',
        gatilho: 'github',
        instrucao: 'Revise.',
        evento: 'pr.aberto',
        repo: 'time/app',
      })
    ).json()) as { id: string }
    const aviso = async () =>
      ((await (await pede('GET', '/routines')).json()) as { id: string; aviso?: string }[]).find(
        (x) => x.id === r.id,
      )?.aviso ?? ''
    const fato = (n: number) => {
      const e = leEventoGithub('PullRequestEvent', pr(`9${n}`, n).payload, 'time/app')
      if (!e) throw new Error('sem evento')
      return e
    }
    const rodou = async () => {
      await app.motor.idle()
      return banco.runs(ws, { rotinaId: r.id, limite: 100 }).length
    }

    // sem acesso: o webhook não dispara e o leitor nem busca o repositório
    app.entregaGithub(ws, fato(50))
    expect(await rodou()).toBe(0)
    const lidos = pedidos.length
    await app.vigiaGithub.step()
    expect(pedidos.length).toBe(lidos)
    expect(await aviso()).toBe('the agent has no access to GitHub')

    // com leitura numa conexão oficial do GitHub: dispara, e o repositório público leva aviso
    const c = banco.createConnection({
      workspaceId: ws,
      app: 'github',
      nome: 'GitHub',
      slug: 'gh',
      transporte: 'http',
      url: 'https://api.githubcopilot.com/mcp/',
      args: [],
      autenticacao: 'token',
    })
    banco.updateConnection(c.id, { estado: 'connected' })
    banco.updateAgent(agente.id, { acessos: { ...agente.acessos, [`app:${c.id}`]: 'ler' } })
    app.entregaGithub(ws, fato(51))
    expect(await rodou()).toBe(1)
    await app.vigiaGithub.step()
    expect(await aviso()).toContain('public repository')

    // passou do teto por hora: o resto fica de fora e a lista conta
    for (let n = 60; n < 90; n++) app.entregaGithub(ws, fato(n))
    expect(await aviso()).toContain('went over 20 triggers per hour')
  })
})
