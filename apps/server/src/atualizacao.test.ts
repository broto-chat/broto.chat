/**
 * Versão nova do servidor (ADR 0058): procura no GitHub (aqui um fetch falso), mostra ao dono,
 * deixa o gatilho para o atualizador e atualiza sozinho de madrugada. Sem rede.
 */

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { config, VERSAO } from '@broto/config'
import { Banco } from '@broto/db'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { criaApp } from './app'
import { Atualizador, COMANDO_DOCKER, COMANDO_VPS, novidadeDe, UNIDADE_ATUALIZADOR } from './atualizacao'
import { criaCifra } from './cifra'

setDefaultTimeout(30_000)

const [ma, mi, pa] = VERSAO.split('-')[0]?.split('.').map(Number) ?? [0, 0, 0]
const NOVA = `${ma}.${(mi ?? 0) + 1}.0`
const VELHA = `${ma}.${mi}.${pa}`
const pacote = [{ name: 'broto-servidor-linux-x64.tar.gz' }, { name: 'SHA256SUMS' }]
const release = (tag: string, extra: object = {}) => ({
  tag_name: tag,
  body: 'Coisas novas',
  html_url: `https://github.com/broto-chat/broto.chat/releases/tag/${tag}`,
  published_at: '2026-12-01T10:00:00Z',
  assets: pacote,
  ...extra,
})

let chamadas: string[] = []
let resposta: unknown = release(`v${NOVA}`)
const busca = (async (url: string) => {
  chamadas.push(String(url))
  return new Response(JSON.stringify(resposta), { status: 200 })
}) as unknown as typeof fetch

describe('novidadeDe', () => {
  test('only a higher version counts, with the server package and the checksum', () => {
    expect(novidadeDe(release(`v${NOVA}`), VERSAO, true)?.versao).toBe(NOVA)
    expect(novidadeDe(release(`v${VELHA}`), VERSAO, true)).toBeNull()
    expect(novidadeDe(release(`v${NOVA}`, { assets: [{ name: 'SHA256SUMS' }] }), VERSAO, true)).toBeNull()
    expect(novidadeDe(release(`v${NOVA}`, { assets: [] }), VERSAO, false)?.versao).toBe(NOVA)
    expect(novidadeDe(release('nova; rm -rf /'), VERSAO, true)).toBeNull()
    expect(novidadeDe(release(`v${NOVA}`, { draft: true }), VERSAO, true)).toBeNull()
  })

  test('address outside the repository becomes the release one', () => {
    const n = novidadeDe(release(`v${NOVA}`, { html_url: 'https://mal.exemplo/x' }), VERSAO, true)
    expect(n?.endereco).toBe(`https://github.com/broto-chat/broto.chat/releases/tag/v${NOVA}`)
  })
})

describe('Atualizador', () => {
  const dir = pastaTemporaria('broto-atualizador-')
  afterAll(() => rmSync(dir, { recursive: true, force: true }))
  let agora = 1_000_000
  let hora = 4
  let comAtualizador = true
  const db = new Banco()
  const novo = (modo: 'vps' | 'docker' | 'nenhum' = 'vps') =>
    new Atualizador({
      db,
      dataDir: dir,
      versao: VERSAO,
      canal: 'estavel',
      modo,
      busca,
      agora: () => agora,
      hora: () => hora,
      existe: (c) => c === UNIDADE_ATUALIZADOR && comAtualizador,
    })

  test('without a known installation, it does not look', async () => {
    chamadas = []
    const e = await novo('nenhum').procura()
    expect(chamadas).toEqual([])
    expect(e.nova).toBeNull()
  })

  test('docker shows the command and has no button', async () => {
    const e = await novo('docker').procura()
    expect(e.nova?.versao).toBe(NOVA)
    expect(e.podeAplicar).toBe(false)
    expect(e.comando).toBe(COMANDO_DOCKER)
  })

  test('VPS without the updater installed shows the command', () => {
    comAtualizador = false
    const e = novo().estado()
    expect(e.podeAplicar).toBe(false)
    expect(e.comando).toBe(COMANDO_VPS)
    expect(() => novo().pede()).toThrow('Run the command')
    comAtualizador = true
  })

  test('the request is only a trigger in the data folder', () => {
    const a = novo()
    const e = a.pede()
    expect(e.atualizandoDesde).toBe(agora)
    const conteudo = JSON.parse(readFileSync(a.pedido, 'utf8'))
    expect(Object.keys(conteudo)).toEqual(['em'])
    expect(existsSync(`${a.pedido}.tmp`)).toBe(false)
  })

  test('the updater result closes the request', () => {
    const a = novo()
    rmSync(a.pedido, { force: true })
    agora += 60_000
    writeFileSync(
      a.arquivoResultado,
      JSON.stringify({ ok: false, versao: NOVA, erro: 'did not start', em: agora / 1000 }),
    )
    const e = a.estado()
    expect(e.atualizandoDesde).toBeNull()
    expect(e.resultado).toMatchObject({ ok: false, erro: 'did not start' })
  })

  test('at dawn it does not retry the version that failed; the button does', async () => {
    const a = novo()
    agora += 21 * 3_600_000
    await a.tique()
    expect(existsSync(a.pedido)).toBe(false)
    expect(a.pede().atualizandoDesde).toBe(agora)
    rmSync(a.pedido, { force: true })
  })

  test('at dawn, with no agent working, it asks for the new version by itself', async () => {
    db.defineEstadoServidor('atualizacao', { pedidoEm: null, recusada: null, procurouEm: null })
    rmSync(join(dir, 'atualizar.resultado'), { force: true })
    const a = novo()
    hora = 3
    await a.tique()
    expect(existsSync(a.pedido)).toBe(false)
    hora = 4
    await a.tique()
    expect(existsSync(a.pedido)).toBe(true)
    rmSync(a.pedido, { force: true })
  })

  test('with automatic off, it only warns', async () => {
    db.defineEstadoServidor('atualizacao', { pedidoEm: null, recusada: null })
    const a = novo()
    a.mudaAutomatica(false)
    await a.tique()
    expect(existsSync(a.pedido)).toBe(false)
    expect(a.estado().nova?.versao).toBe(NOVA)
  })

  test('GitHub error stays in the state, without breaking anything', async () => {
    const a = new Atualizador({
      db: new Banco(),
      dataDir: dir,
      versao: VERSAO,
      canal: 'estavel',
      modo: 'vps',
      busca: (async () => new Response('x', { status: 503 })) as unknown as typeof fetch,
    })
    const e = await a.procura()
    expect(e.erro).toContain('503')
    expect(e.nova).toBeNull()
  })
})

describe('routes', () => {
  const dir = pastaTemporaria('broto-atualizacao-rotas-')
  const cfg = config({
    DATA_DIR: dir,
    OLLAMA_URL: 'http://127.0.0.1:1',
    PUBLIC_URL: 'https://broto.exemplo.com',
    CADASTRO_ABERTO: 'true',
    LIMITE_TENTATIVAS: '1000',
    BROTO_INSTALACAO: 'vps',
  })
  let app: ReturnType<typeof criaApp>
  // biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
  type Json = any
  const pede = async (metodo: string, caminho: string, cookie = '', corpo?: unknown) => {
    const r = await app.app.request(`https://broto.exemplo.com${caminho}`, {
      method: metodo,
      headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    })
    const dados: Json = await r.json().catch(() => null)
    return { status: r.status, dados, cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '' }
  }
  let dona = ''
  let outro = ''

  beforeAll(async () => {
    resposta = release(`v${NOVA}`)
    app = criaApp({
      config: cfg,
      db: new Banco(),
      cifra: await criaCifra('a'.repeat(32)),
      buscaAtualizacao: busca,
      existeArquivo: (c) => c === UNIDADE_ATUALIZADOR,
    })
    const cad = (nome: string, email: string) =>
      pede('POST', '/api/account/signup', '', { nome, email, senha: 'senha-bem-longa-1' })
    dona = (await cad('Ana', 'ana@atz.test')).cookie
    outro = (await cad('Bia', 'bia@atz.test')).cookie
  })
  afterAll(() => {
    app.encerra()
    rmSync(dir, { recursive: true, force: true })
  })

  test('no account: 401; owner of another workspace (open signup): 403', async () => {
    expect((await pede('GET', '/api/server/update')).status).toBe(401)
    expect((await pede('GET', '/api/server/update', outro)).status).toBe(403)
    expect((await pede('POST', '/api/server/update/apply', outro)).status).toBe(403)
  })

  test('the owner looks, sees the new one and asks; the trigger shows in the data folder', async () => {
    const p = await pede('POST', '/api/server/update/check', dona)
    expect(p.status).toBe(200)
    expect(p.dados).toMatchObject({ modo: 'vps', atual: VERSAO, podeAplicar: true, comando: null })
    expect(p.dados.nova.versao).toBe(NOVA)
    const a = await pede('POST', '/api/server/update/apply', dona)
    expect(a.status).toBe(200)
    expect(a.dados.atualizandoDesde).toBeNumber()
    expect(existsSync(join(dir, 'atualizar.pedido'))).toBe(true)
  })

  test('turns the automatic one on and off', async () => {
    const r = await pede('PATCH', '/api/server/update', dona, { automatica: false })
    expect(r.dados.automatica).toBe(false)
    expect((await pede('PATCH', '/api/server/update', dona, { automatica: 'sim' })).status).toBe(400)
  })

  test('without a new version, apply answers 409', async () => {
    rmSync(join(dir, 'atualizar.pedido'), { force: true })
    resposta = release(`v${VELHA}`)
    await pede('POST', '/api/server/update/check', dona)
    expect((await pede('POST', '/api/server/update/apply', dona)).status).toBe(409)
  })
})
