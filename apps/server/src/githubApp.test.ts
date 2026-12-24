/**
 * GitHub App do servidor (#435, ADR 0037): manifest, callback, instalação, token de instalação,
 * webhook assinado, co-author e segredo fora de log e resposta. GitHub mockado, sem rede.
 */

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, setSystemTime, test } from 'bun:test'
import { createHmac, createPublicKey, createVerify, generateKeyPairSync } from 'node:crypto'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'
import {
  APP_GITHUB_SECRET,
  appJwt,
  COAUTOR_GITHUB,
  commitMessage,
  GITHUB_EVENTS,
  GITHUB_PERMISSIONS,
  manifestProblems,
  publicUrlValidate,
  States,
  signatureValidate,
} from './githubApp'

setDefaultTimeout(30_000)

const dir = temporaryFolder('broto-github-app-')
const PUBLIC = 'https://broto.exemplo.com.br'
const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
})
const WEBHOOK_SECRET = 'whsec-de-teste-1234567890'
const CLIENT_SECRET = 'client-secret-de-teste'

const calls: { url: string; metodo: string; auth: string | null }[] = []
let appInstallation = 555
let issuedTokens = 0
const fakeGithub = (async (url: string | URL | Request, init?: RequestInit) => {
  const u = String(url)
  const method = init?.method ?? 'GET'
  const auth = new Headers(init?.headers).get('authorization')
  calls.push({ url: u, metodo: method, auth })
  const json = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status })
  if (u.includes('/app-manifests/codigo-bom/conversions'))
    return json(
      {
        id: 42,
        slug: 'broto-teste',
        client_id: 'Iv1.x',
        client_secret: CLIENT_SECRET,
        pem: privateKey,
        webhook_secret: WEBHOOK_SECRET,
      },
      201,
    )
  if (u.includes('/app-manifests/')) return json({ message: 'Not Found' }, 404)
  if (u.endsWith('/app/installations/777') && method === 'GET')
    return json({ app_id: 999, account: { login: 'intruso' } })
  if (u.endsWith('/app/installations/555') && method === 'GET')
    return json({ app_id: appInstallation, account: { login: 'minha-org' } })
  if (u.endsWith('/app/installations/555') && method === 'DELETE') return new Response(null, { status: 204 })
  if (u.endsWith('/app/installations/555/access_tokens')) {
    issuedTokens++
    return json(
      { token: `ghs_token_${issuedTokens}`, expires_at: new Date(Date.now() + 3_600_000).toISOString() },
      201,
    )
  }
  if (u.includes('/installation/repositories'))
    return json({ repositories: [{ full_name: 'minha-org/repo' }] })
  return json({}, 404)
}) as typeof fetch

let app: ReturnType<typeof createApp>
const database = new Db()
const logs: string[] = []

beforeAll(async () => {
  const cfg = config({
    DATA_DIR: dir,
    OLLAMA_URL: 'http://127.0.0.1:1',
    PUBLIC_URL: PUBLIC,
    CADASTRO_ABERTO: 'true',
    LIMITE_TENTATIVAS: '1000',
  })
  app = createApp({
    config: cfg,
    db: database,
    cifra: await createCipher('s'.repeat(32)),
    buscaGithub: fakeGithub,
    log: {
      debug: () => {},
      info: (m, d) => void logs.push(m + JSON.stringify(d ?? {})),
      warn: (m, d) => void logs.push(m + JSON.stringify(d ?? {})),
      error: (m, d) => void logs.push(m + JSON.stringify(d ?? {})),
    },
  })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any
const person = (host = PUBLIC) => {
  let cookie = ''
  return async (method: string, path: string, body?: unknown, extra: Record<string, string> = {}) => {
    const r = await app.app.request(`${host}${path}`, {
      method: method,
      headers: { 'content-type': 'application/json', cookie, ...extra },
      redirect: 'manual',
      ...(body !== undefined ? { body: typeof body === 'string' ? body : JSON.stringify(body) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    const text = await r.text()
    let data: Json = null
    try {
      data = JSON.parse(text)
    } catch {}
    return { status: r.status, dados: data, texto: text, local: r.headers.get('location') }
  }
}

const fresh = async (email: string) => {
  const u = person()
  const ws = (await u('POST', '/api/account/signup', { nome: 'Dono', email, senha: 'senha-bem-longa-1' }))
    .dados.workspaces[0].id as string
  return { u, ws }
}

describe('pure functions', () => {
  test('co-author: only Claude, never an agent', () => {
    const m = commitMessage(
      'feat: x\n\nCo-authored-by: Davi <davi@exemplo.dev>\nco-authored-by: Outro <o@agents.127.0.0.1>',
    )
    expect(m).toBe(`feat: x\n\n${COAUTOR_GITHUB}\n`)
    expect(m.match(/co-authored-by/gi)).toHaveLength(1)
  })
  test('RS256 JWT with the app iss and at most 10 min', () => {
    const jwt = appJwt(42, privateKey, 1_800_000_000_000)
    const [h, p, s] = jwt.split('.') as [string, string, string]
    const body = JSON.parse(Buffer.from(p, 'base64url').toString())
    expect(body.iss).toBe('42')
    expect(body.exp - body.iat).toBeLessThanOrEqual(600)
    const v = createVerify('RSA-SHA256')
    v.update(`${h}.${p}`)
    expect(v.verify(createPublicKey(publicKey), Buffer.from(s, 'base64url'))).toBe(true)
  })
  test('webhook signature', () => {
    const ok = `sha256=${createHmac('sha256', 'x').update('corpo').digest('hex')}`
    expect(signatureValidate('x', 'corpo', ok)).toBe(true)
    expect(signatureValidate('x', 'outro', ok)).toBe(false)
    expect(signatureValidate('x', 'corpo', undefined)).toBe(false)
    expect(signatureValidate('x', 'corpo', 'sha256=curto')).toBe(false)
  })
  test('state: single use, valid for 10 minutes and returns the person and the workspace', () => {
    const states = new States()
    const owner = { pessoaId: 'p1', workspaceId: 'w1', tipo: 'manifest' as const }
    const start = Date.now()
    try {
      const s1 = states.save(owner)
      expect(states.get(s1)).toMatchObject(owner)
      expect(states.get(s1)).toBeNull()
      expect(states.get('inventado')).toBeNull()

      const at9 = states.save(owner)
      const at11 = states.save(owner)
      setSystemTime(new Date(start + 9 * 60_000))
      expect(states.get(at9)).toMatchObject(owner)
      setSystemTime(new Date(start + 11 * 60_000))
      expect(states.get(at11)).toBeNull()
    } finally {
      setSystemTime()
    }
  })
  test('only public https works', () => {
    expect(publicUrlValidate('https://broto.exemplo.com.br')).toBe(true)
    for (const u of [
      'http://broto.exemplo.com.br',
      'https://localhost:3000',
      'https://192.168.0.5',
      'http://127.0.0.1:3000',
    ])
      expect(publicUrlValidate(u)).toBe(false)
  })
})

describe('fluxo completo', () => {
  test('state, manifest, callback, installation, token, test, disconnect', async () => {
    const { u, ws } = await fresh('dono@github-app.test')
    const base = `/api/w/${ws}/github-app`
    expect((await u('GET', base)).dados).toMatchObject({ estado: 'nao_criado', podeConectar: true })

    // manifest: permissões mínimas, redirecionamentos do próprio servidor
    const m = (await u('POST', `${base}/manifest`, {})).dados
    expect(m.acao).toStartWith('https://github.com/settings/apps/new?state=')
    expect(m.manifest.default_permissions).toEqual({
      metadata: 'read',
      contents: 'write',
      pull_requests: 'write',
      issues: 'write',
    })
    expect(manifestProblems(m.manifest)).toEqual([])
    expect(m.manifest.default_events).toEqual([
      'issues',
      'issue_comment',
      'pull_request',
      'pull_request_review',
      'push',
    ])
    expect(m.manifest.redirect_url).toBe(`${PUBLIC}/api/w/${ws}/github-app/callback`)
    expect(m.manifest.public).toBe(false)
    const state = new URL(m.acao).searchParams.get('state') as string

    // state errado e código ruim não criam nada
    expect((await u('GET', `${base}/callback?code=codigo-bom&state=falso`)).local).toContain('github=erro')
    expect((await u('GET', `${base}/callback?code=codigo-bom&state=${state}`)).local).toContain('github=ok')
    expect((await u('GET', base)).dados).toMatchObject({
      estado: 'criado',
      app: { id: 42, slug: 'broto-teste' },
    })
    // state de uso único
    expect((await u('GET', `${base}/callback?code=codigo-bom&state=${state}`)).local).toContain('github=erro')

    // o cofre guarda cifrado; a chave nunca aparece
    const encrypted = database.secret(ws, APP_GITHUB_SECRET) as string
    expect(encrypted).not.toContain('PRIVATE KEY')
    expect(encrypted).not.toContain(WEBHOOK_SECRET)

    // instalação: state próprio, e a instalação precisa ser deste app
    const inst = (await u('POST', `${base}/instalar`, {})).dados
    expect(inst.acao).toStartWith('https://github.com/apps/broto-teste/installations/new?state=')
    const s2 = new URL(inst.acao).searchParams.get('state') as string
    expect((await u('GET', `${base}/instalada?installation_id=777&state=${s2}`)).local).toContain(
      'github=erro',
    )
    const s3 = new URL((await u('POST', `${base}/instalar`, {})).dados.acao).searchParams.get(
      'state',
    ) as string
    appInstallation = 42
    expect((await u('GET', `${base}/instalada?installation_id=555&state=${s3}`)).local).toContain('github=ok')
    expect((await u('GET', base)).dados).toMatchObject({
      estado: 'instalado',
      instalacao: { id: 555, conta: 'minha-org' },
    })

    // instalado: os agentes ganham as ferramentas do GitHub pelo app, uma conexão só
    const fromApp = database.connections(ws).filter((x) => x.autenticacao === 'github-app')
    expect(fromApp).toHaveLength(1)
    expect(fromApp[0]).toMatchObject({ app: 'github', url: 'https://api.githubcopilot.com/mcp/' })
    const cx = fromApp[0]?.id as string
    // o endereço não muda nem recebe token: o token do app só vai para o GitHub
    expect(
      (await u('PATCH', `/api/w/${ws}/connections/${cx}`, { url: 'https://outro.exemplo.com/mcp' })).status,
    ).toBe(400)
    expect((await u('PATCH', `/api/w/${ws}/connections/${cx}`, { token: 'ghp_x' })).status).toBe(400)
    // pedir de novo não cria outra; e só vale para o GitHub do catálogo
    const r1 = await u('POST', `/api/w/${ws}/connections`, { app: 'slack', autenticacao: 'github-app' })
    expect(r1.status).toBe(400)

    // token sob demanda e em cache; testar não devolve o token
    const t = await u('POST', `${base}/testar`, {})
    expect(t.dados).toEqual({ repositorios: ['minha-org/repo'] })
    expect(t.texto).not.toContain('ghs_')
    await u('POST', `${base}/testar`, {})
    expect(issuedTokens).toBe(1)
    expect(await app.githubApp.token(ws)).toBe('ghs_token_1')
    const tokenUsage = calls.filter((c) => c.url.includes('/installation/repositories'))
    expect(tokenUsage[0]?.auth).toBe('Bearer ghs_token_1')
    const issuance = calls.find((c) => c.url.endsWith('/access_tokens'))
    expect(issuance?.auth).toMatch(/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/)

    // rastro de cada passo, sem valor de segredo
    const types = database.events(ws, 100, { tipo: 'github.' }).map((e) => e.tipo)
    for (const t of [
      'github.manifest_criado',
      'github.app_criado',
      'github.state_recusado',
      'github.instalado',
      'github.token_emitido',
    ])
      expect(types).toContain(t)
    const everything = JSON.stringify(database.events(ws, 200)) + logs.join('\n')
    for (const secret of ['PRIVATE KEY', WEBHOOK_SECRET, CLIENT_SECRET, 'ghs_token'])
      expect(everything).not.toContain(secret)

    // webhook: sem assinatura, 401 e rastro; com assinatura, desinstalar limpa a instalação
    const body = JSON.stringify({ action: 'deleted', installation: { id: 555 } })
    const wh = `/api/github-app/${ws}/webhook`
    expect((await u('POST', wh, body, { 'x-github-event': 'installation' })).status).toBe(401)
    expect(database.events(ws, 50, { tipo: 'github.webhook_recusado' })).toHaveLength(1)
    const assin = `sha256=${createHmac('sha256', WEBHOOK_SECRET).update(body).digest('hex')}`
    expect(
      (await u('POST', wh, body, { 'x-github-event': 'installation', 'x-hub-signature-256': assin })).status,
    ).toBe(200)
    expect((await u('GET', base)).dados.estado).toBe('criado')

    // webhook: corpo grande, entrega repetida e id de outra instalação
    const large = 'x'.repeat(1_000_001)
    expect((await u('POST', wh, large, { 'x-github-event': 'installation' })).status).toBe(413)
    const sign = (b: string) => `sha256=${createHmac('sha256', WEBHOOK_SECRET).update(b).digest('hex')}`
    const other = JSON.stringify({ action: 'deleted', installation: { id: 999 } })
    const h = (b: string, id: string) => ({
      'x-github-event': 'installation',
      'x-hub-signature-256': sign(b),
      'x-github-delivery': id,
    })
    expect((await u('POST', wh, other, h(other, 'd1'))).status).toBe(200)
    expect((await u('GET', base)).dados.estado).toBe('criado')
    expect((await u('POST', wh, other, h(other, 'd1'))).status).toBe(409)
    // só uma recusa no rastro por minuto
    expect(database.events(ws, 50, { tipo: 'github.webhook_recusado' })).toHaveLength(1)

    // desconectar apaga o cofre
    expect((await u('DELETE', base)).status).toBe(200)
    expect(database.secret(ws, APP_GITHUB_SECRET)).toBeNull()
    expect((await u('GET', base)).dados.estado).toBe('nao_criado')
    expect(database.events(ws, 50, { tipo: 'github.desconectado' })).toHaveLength(1)
  })

  test('tools through the app only after installed', async () => {
    const { u, ws } = await fresh('dono-ferramentas@github-app.test')
    const r = await u('POST', `/api/w/${ws}/connections`, { app: 'github', autenticacao: 'github-app' })
    expect(r.status).toBe(409)
    expect(database.connections(ws)).toHaveLength(0)
  })

  test('without a session it does not connect', async () => {
    const { ws } = await fresh('dono2@github-app.test')
    expect((await person()('POST', `/api/w/${ws}/github-app/manifest`, {})).status).toBe(401)
  })

  test('without a public URL the error is clear and nothing is created', async () => {
    const cfg = config({
      DATA_DIR: dir,
      OLLAMA_URL: 'http://127.0.0.1:1',
      PUBLIC_URL: 'http://localhost:3000',
      CADASTRO_ABERTO: 'true',
      LIMITE_TENTATIVAS: '1000',
    })
    const local = createApp({
      config: cfg,
      db: new Db(),
      cifra: await createCipher('s'.repeat(32)),
      buscaGithub: fakeGithub,
    })
    const r = await local.app.request('http://localhost:3000/api/account/signup', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nome: 'L', email: 'l@github-app.test', senha: 'senha-bem-longa-1' }),
    })
    const cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    const ws = ((await r.json()) as Json).workspaces[0].id
    const est = await local.app.request(`http://localhost:3000/api/w/${ws}/github-app`, {
      headers: { cookie },
    })
    expect(((await est.json()) as Json).podeConectar).toBe(false)
    const man = await local.app.request(`http://localhost:3000/api/w/${ws}/github-app/manifest`, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: '{}',
    })
    expect(man.status).toBe(400)
    expect(((await man.json()) as Json).erro).toContain('PUBLIC_URL')
    local.encerra()
  })
})

describe('GitHub App manifest', () => {
  const permissions = { metadata: 'read', contents: 'write', pull_requests: 'write', issues: 'write' }
  test('the app manifest has no problems', () => {
    expect(
      manifestProblems({ default_permissions: GITHUB_PERMISSIONS, default_events: GITHUB_EVENTS }),
    ).toEqual([])
  })
  test('refuses installation and event without permission', () => {
    const p = manifestProblems({
      default_permissions: permissions,
      default_events: ['installation', 'installation_repositories'],
    })
    expect(p).toHaveLength(2)
    expect(
      manifestProblems({ default_permissions: { metadata: 'read' }, default_events: ['push', 'issues'] }),
    ).toHaveLength(2)
    expect(
      manifestProblems({
        default_permissions: permissions,
        default_events: ['push', 'issues', 'pull_request'],
      }),
    ).toEqual([])
  })
})
