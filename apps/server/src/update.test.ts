/**
 * Versão nova do servidor (ADR 0058): procura no GitHub (aqui um fetch falso), mostra ao dono,
 * deixa o gatilho para o atualizador e atualiza sozinho de madrugada. Sem rede.
 */

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { config, VERSION } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'
import { DOCKER_COMMAND, newsOf, UPDATER_UNIT, Updater, VPS_COMMAND } from './update'

setDefaultTimeout(30_000)

const [ma, mi, pa] = VERSION.split('-')[0]?.split('.').map(Number) ?? [0, 0, 0]
const NEW = `${ma}.${(mi ?? 0) + 1}.0`
const OLD = `${ma}.${mi}.${pa}`
const bundle = [{ name: 'broto-servidor-linux-x64.tar.gz' }, { name: 'SHA256SUMS' }]
const release = (tag: string, extra: object = {}) => ({
  tag_name: tag,
  body: 'Coisas novas',
  html_url: `https://github.com/broto-chat/broto.chat/releases/tag/${tag}`,
  published_at: '2026-12-01T10:00:00Z',
  assets: bundle,
  ...extra,
})

let calls: string[] = []
let response: unknown = release(`v${NEW}`)
const search = (async (url: string) => {
  calls.push(String(url))
  return new Response(JSON.stringify(response), { status: 200 })
}) as unknown as typeof fetch

describe('newsOf', () => {
  test('only a higher version counts, with the server package and the checksum', () => {
    expect(newsOf(release(`v${NEW}`), VERSION, true)?.versao).toBe(NEW)
    expect(newsOf(release(`v${OLD}`), VERSION, true)).toBeNull()
    expect(newsOf(release(`v${NEW}`, { assets: [{ name: 'SHA256SUMS' }] }), VERSION, true)).toBeNull()
    expect(newsOf(release(`v${NEW}`, { assets: [] }), VERSION, false)?.versao).toBe(NEW)
    expect(newsOf(release('nova; rm -rf /'), VERSION, true)).toBeNull()
    expect(newsOf(release(`v${NEW}`, { draft: true }), VERSION, true)).toBeNull()
  })

  test('address outside the repository becomes the release one', () => {
    const n = newsOf(release(`v${NEW}`, { html_url: 'https://mal.exemplo/x' }), VERSION, true)
    expect(n?.endereco).toBe(`https://github.com/broto-chat/broto.chat/releases/tag/v${NEW}`)
  })
})

describe('Atualizador', () => {
  const dir = temporaryFolder('broto-atualizador-')
  afterAll(() => rmSync(dir, { recursive: true, force: true }))
  let now = 1_000_000
  let hour = 4
  let withUpdater = true
  const db = new Db()
  const fresh = (mode: 'vps' | 'docker' | 'nenhum' = 'vps') =>
    new Updater({
      db,
      dataDir: dir,
      versao: VERSION,
      canal: 'estavel',
      modo: mode,
      busca: search,
      agora: () => now,
      hora: () => hour,
      existe: (c) => c === UPDATER_UNIT && withUpdater,
    })

  test('without a known installation, it does not look', async () => {
    calls = []
    const e = await fresh('nenhum').lookup()
    expect(calls).toEqual([])
    expect(e.nova).toBeNull()
  })

  test('docker shows the command and has no button', async () => {
    const e = await fresh('docker').lookup()
    expect(e.nova?.versao).toBe(NEW)
    expect(e.podeAplicar).toBe(false)
    expect(e.comando).toBe(DOCKER_COMMAND)
  })

  test('VPS without the updater installed shows the command', () => {
    withUpdater = false
    const e = fresh().state()
    expect(e.podeAplicar).toBe(false)
    expect(e.comando).toBe(VPS_COMMAND)
    expect(() => fresh().request()).toThrow('Run the command')
    withUpdater = true
  })

  test('the request is only a trigger in the data folder', () => {
    const a = fresh()
    const e = a.request()
    expect(e.atualizandoDesde).toBe(now)
    const content = JSON.parse(readFileSync(a.pedido, 'utf8'))
    expect(Object.keys(content)).toEqual(['em'])
    expect(existsSync(`${a.pedido}.tmp`)).toBe(false)
  })

  test('the updater result closes the request', () => {
    const a = fresh()
    rmSync(a.pedido, { force: true })
    now += 60_000
    writeFileSync(
      a.arquivoResultado,
      JSON.stringify({ ok: false, versao: NEW, erro: 'did not start', em: now / 1000 }),
    )
    const e = a.state()
    expect(e.atualizandoDesde).toBeNull()
    expect(e.resultado).toMatchObject({ ok: false, erro: 'did not start' })
  })

  test('at dawn it does not retry the version that failed; the button does', async () => {
    const a = fresh()
    now += 21 * 3_600_000
    await a.tick()
    expect(existsSync(a.pedido)).toBe(false)
    expect(a.request().atualizandoDesde).toBe(now)
    rmSync(a.pedido, { force: true })
  })

  test('at dawn, with no agent working, it asks for the new version by itself', async () => {
    db.setServerState('atualizacao', { pedidoEm: null, recusada: null, procurouEm: null })
    rmSync(join(dir, 'atualizar.resultado'), { force: true })
    const a = fresh()
    hour = 3
    await a.tick()
    expect(existsSync(a.pedido)).toBe(false)
    hour = 4
    await a.tick()
    expect(existsSync(a.pedido)).toBe(true)
    rmSync(a.pedido, { force: true })
  })

  test('with automatic off, it only warns', async () => {
    db.setServerState('atualizacao', { pedidoEm: null, recusada: null })
    const a = fresh()
    a.changeAutomatic(false)
    await a.tick()
    expect(existsSync(a.pedido)).toBe(false)
    expect(a.state().nova?.versao).toBe(NEW)
  })

  test('GitHub error stays in the state, without breaking anything', async () => {
    const a = new Updater({
      db: new Db(),
      dataDir: dir,
      versao: VERSION,
      canal: 'estavel',
      modo: 'vps',
      busca: (async () => new Response('x', { status: 503 })) as unknown as typeof fetch,
    })
    const e = await a.lookup()
    expect(e.erro).toContain('503')
    expect(e.nova).toBeNull()
  })
})

describe('routes', () => {
  const dir = temporaryFolder('broto-atualizacao-rotas-')
  const cfg = config({
    DATA_DIR: dir,
    OLLAMA_URL: 'http://127.0.0.1:1',
    PUBLIC_URL: 'https://broto.exemplo.com',
    CADASTRO_ABERTO: 'true',
    LIMITE_TENTATIVAS: '1000',
    BROTO_INSTALACAO: 'vps',
  })
  let app: ReturnType<typeof createApp>
  // biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
  type Json = any
  const request = async (method: string, path: string, cookie = '', body?: unknown) => {
    const r = await app.app.request(`https://broto.exemplo.com${path}`, {
      method: method,
      headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const data: Json = await r.json().catch(() => null)
    return { status: r.status, dados: data, cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '' }
  }
  let owner = ''
  let other = ''

  beforeAll(async () => {
    response = release(`v${NEW}`)
    app = createApp({
      config: cfg,
      db: new Db(),
      cifra: await createCipher('a'.repeat(32)),
      buscaAtualizacao: search,
      existeArquivo: (c) => c === UPDATER_UNIT,
    })
    const cad = (name: string, email: string) =>
      request('POST', '/api/account/signup', '', { nome: name, email, senha: 'senha-bem-longa-1' })
    owner = (await cad('Ana', 'ana@atz.test')).cookie
    other = (await cad('Bia', 'bia@atz.test')).cookie
  })
  afterAll(() => {
    app.encerra()
    rmSync(dir, { recursive: true, force: true })
  })

  test('no account: 401; owner of another workspace (open signup): 403', async () => {
    expect((await request('GET', '/api/server/update')).status).toBe(401)
    expect((await request('GET', '/api/server/update', other)).status).toBe(403)
    expect((await request('POST', '/api/server/update/apply', other)).status).toBe(403)
  })

  test('the owner looks, sees the new one and asks; the trigger shows in the data folder', async () => {
    const p = await request('POST', '/api/server/update/check', owner)
    expect(p.status).toBe(200)
    expect(p.dados).toMatchObject({ modo: 'vps', atual: VERSION, podeAplicar: true, comando: null })
    expect(p.dados.nova.versao).toBe(NEW)
    const a = await request('POST', '/api/server/update/apply', owner)
    expect(a.status).toBe(200)
    expect(a.dados.atualizandoDesde).toBeNumber()
    expect(existsSync(join(dir, 'atualizar.pedido'))).toBe(true)
  })

  test('turns the automatic one on and off', async () => {
    const r = await request('PATCH', '/api/server/update', owner, { automatica: false })
    expect(r.dados.automatica).toBe(false)
    expect((await request('PATCH', '/api/server/update', owner, { automatica: 'sim' })).status).toBe(400)
  })

  test('without a new version, apply answers 409', async () => {
    rmSync(join(dir, 'atualizar.pedido'), { force: true })
    response = release(`v${OLD}`)
    await request('POST', '/api/server/update/check', owner)
    expect((await request('POST', '/api/server/update/apply', owner)).status).toBe(409)
  })
})
