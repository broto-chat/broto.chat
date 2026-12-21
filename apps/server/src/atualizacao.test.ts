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
  html_url: `https://github.com/broto-chat/broto-chat/releases/tag/${tag}`,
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
  test('só vale versão maior, com o pacote do servidor e a soma', () => {
    expect(novidadeDe(release(`v${NOVA}`), VERSAO, true)?.versao).toBe(NOVA)
    expect(novidadeDe(release(`v${VELHA}`), VERSAO, true)).toBeNull()
    expect(novidadeDe(release(`v${NOVA}`, { assets: [{ name: 'SHA256SUMS' }] }), VERSAO, true)).toBeNull()
    expect(novidadeDe(release(`v${NOVA}`, { assets: [] }), VERSAO, false)?.versao).toBe(NOVA)
    expect(novidadeDe(release('nova; rm -rf /'), VERSAO, true)).toBeNull()
    expect(novidadeDe(release(`v${NOVA}`, { draft: true }), VERSAO, true)).toBeNull()
  })

  test('endereço de fora do repositório vira o da release', () => {
    const n = novidadeDe(release(`v${NOVA}`, { html_url: 'https://mal.exemplo/x' }), VERSAO, true)
    expect(n?.endereco).toBe(`https://github.com/broto-chat/broto-chat/releases/tag/v${NOVA}`)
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

  test('sem instalação conhecida, não procura', async () => {
    chamadas = []
    const e = await novo('nenhum').procura()
    expect(chamadas).toEqual([])
    expect(e.nova).toBeNull()
  })

  test('docker mostra o comando e não tem botão', async () => {
    const e = await novo('docker').procura()
    expect(e.nova?.versao).toBe(NOVA)
    expect(e.podeAplicar).toBe(false)
    expect(e.comando).toBe(COMANDO_DOCKER)
  })

  test('VPS sem o atualizador instalado mostra o comando', () => {
    comAtualizador = false
    const e = novo().estado()
    expect(e.podeAplicar).toBe(false)
    expect(e.comando).toBe(COMANDO_VPS)
    expect(() => novo().pede()).toThrow('Run the command')
    comAtualizador = true
  })

  test('o pedido é só um gatilho na pasta de dados', () => {
    const a = novo()
    const e = a.pede()
    expect(e.atualizandoDesde).toBe(agora)
    const conteudo = JSON.parse(readFileSync(a.pedido, 'utf8'))
    expect(Object.keys(conteudo)).toEqual(['em'])
    expect(existsSync(`${a.pedido}.tmp`)).toBe(false)
  })

  test('o resultado do atualizador fecha o pedido', () => {
    const a = novo()
    rmSync(a.pedido, { force: true })
    agora += 60_000
    writeFileSync(
      a.arquivoResultado,
      JSON.stringify({ ok: false, versao: NOVA, erro: 'não ligou', em: agora / 1000 }),
    )
    const e = a.estado()
    expect(e.atualizandoDesde).toBeNull()
    expect(e.resultado).toMatchObject({ ok: false, erro: 'não ligou' })
  })

  test('de madrugada não tenta de novo a versão que falhou; o botão tenta', async () => {
    const a = novo()
    agora += 21 * 3_600_000
    await a.tique()
    expect(existsSync(a.pedido)).toBe(false)
    expect(a.pede().atualizandoDesde).toBe(agora)
    rmSync(a.pedido, { force: true })
  })

  test('de madrugada, sem agente trabalhando, pede sozinho a versão nova', async () => {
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

  test('com a automática desligada, só avisa', async () => {
    db.defineEstadoServidor('atualizacao', { pedidoEm: null, recusada: null })
    const a = novo()
    a.mudaAutomatica(false)
    await a.tique()
    expect(existsSync(a.pedido)).toBe(false)
    expect(a.estado().nova?.versao).toBe(NOVA)
  })

  test('erro do GitHub fica no estado, sem derrubar nada', async () => {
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

describe('rotas', () => {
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
      pede('POST', '/api/conta/cadastro', '', { nome, email, senha: 'senha-bem-longa-1' })
    dona = (await cad('Ana', 'ana@atz.test')).cookie
    outro = (await cad('Bia', 'bia@atz.test')).cookie
  })
  afterAll(() => {
    app.encerra()
    rmSync(dir, { recursive: true, force: true })
  })

  test('sem conta: 401; dono de outro workspace (cadastro aberto): 403', async () => {
    expect((await pede('GET', '/api/servidor/atualizacao')).status).toBe(401)
    expect((await pede('GET', '/api/servidor/atualizacao', outro)).status).toBe(403)
    expect((await pede('POST', '/api/servidor/atualizacao/aplicar', outro)).status).toBe(403)
  })

  test('a dona procura, vê a nova e pede; o gatilho aparece na pasta de dados', async () => {
    const p = await pede('POST', '/api/servidor/atualizacao/procurar', dona)
    expect(p.status).toBe(200)
    expect(p.dados).toMatchObject({ modo: 'vps', atual: VERSAO, podeAplicar: true, comando: null })
    expect(p.dados.nova.versao).toBe(NOVA)
    const a = await pede('POST', '/api/servidor/atualizacao/aplicar', dona)
    expect(a.status).toBe(200)
    expect(a.dados.atualizandoDesde).toBeNumber()
    expect(existsSync(join(dir, 'atualizar.pedido'))).toBe(true)
  })

  test('liga e desliga a automática', async () => {
    const r = await pede('PATCH', '/api/servidor/atualizacao', dona, { automatica: false })
    expect(r.dados.automatica).toBe(false)
    expect((await pede('PATCH', '/api/servidor/atualizacao', dona, { automatica: 'sim' })).status).toBe(400)
  })

  test('sem versão nova, aplicar responde 409', async () => {
    rmSync(join(dir, 'atualizar.pedido'), { force: true })
    resposta = release(`v${VELHA}`)
    await pede('POST', '/api/servidor/atualizacao/procurar', dona)
    expect((await pede('POST', '/api/servidor/atualizacao/aplicar', dona)).status).toBe(409)
  })
})
