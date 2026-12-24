import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { hashPassword } from './auth'
import { createCipher } from './cipher'
import type { Email } from './email'
import { createLog } from './observabilidade'
import { PASSWORD_LINK_VALIDITY_MS, PasswordRequests } from './recoverPassword'

describe('new password links (#710)', () => {
  test('valid once, only the last one, and expires', () => {
    let agora = 1_000
    const p = new PasswordRequests(60_000, () => agora)
    const velho = p.create('ana')
    const novo = p.create('ana')
    expect(p.spend(velho)).toBeNull()
    expect(p.spend(novo)).toBe('ana')
    expect(p.spend(novo)).toBeNull()
    const t = p.create('bia')
    agora += 60_001
    expect(p.spend(t)).toBeNull()
  })

  test('forgetting deletes the person link and the token does not become a stored key', () => {
    const p = new PasswordRequests()
    const t = p.create('ana')
    expect(t.length).toBeGreaterThanOrEqual(43)
    expect(JSON.stringify([...(p as unknown as { porHash: Map<string, unknown> }).porHash])).not.toContain(t)
    p.forget('ana')
    expect(p.spend(t)).toBeNull()
  })

  test('by default the link expires in 30 minutes', () => {
    expect(PASSWORD_LINK_VALIDITY_MS).toBe(30 * 60_000)
    let agora = 0
    const p = new PasswordRequests(undefined, () => agora)
    const t = p.create('ana')
    const u = p.create('bia')
    agora = 30 * 60_000 - 1
    expect(p.spend(t)).toBe('ana')
    agora = 30 * 60_000
    expect(p.spend(u)).toBeNull()
  })

  test('too many requests: the oldest goes first', () => {
    const p = new PasswordRequests(60_000, () => 0, 2)
    const a = p.create('a')
    const b = p.create('b')
    const c = p.create('c')
    expect(p.spend(a)).toBeNull()
    expect(p.spend(b)).toBe('b')
    expect(p.spend(c)).toBe('c')
  })

  test('expired and excess ones go on their own', () => {
    let agora = 0
    const p = new PasswordRequests(10, () => agora, 3)
    for (const id of ['a', 'b', 'c', 'd']) p.create(id)
    expect(p.tamanho).toBe(3)
    agora = 100
    p.create('e')
    expect(p.tamanho).toBe(1)
  })
})

const dir = temporaryFolder('broto-senha-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', PUBLIC_URL: 'http://broto.test' })
let app: ReturnType<typeof createApp>
const banco = new Db()
const enviados: Email[] = []
const linhas: string[] = []

beforeAll(async () => {
  app = createApp({
    config: cfg,
    db: banco,
    cifra: await createCipher('s'.repeat(32)),
    enviador: async (e) => {
      enviados.push(e)
    },
    log: createLog('debug', 'json', (l) => linhas.push(l)),
  })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

const pede = async (caminho: string, corpo: unknown, cookie = '', ip = '10.0.0.1') => {
  const r = await app.app.request(
    caminho,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify(corpo),
    },
    { ip },
  )
  return { status: r.status, dados: (await r.json()) as Json, cookie: r.headers.get('set-cookie') ?? '' }
}

const tokenDo = (e: Email | undefined) => e?.texto.match(/redefinir-senha#t=([\w-]+)/)?.[1] ?? ''

describe('forgot password, for who only signed in through SSO (#710)', () => {
  test('SSO account (random password) creates a password through the link and gets in', async () => {
    // como o SSO criava a conta antes do #688: senha que ninguém sabe
    banco.createPerson('sso@empresa.test', 'Sol', await hashPassword(crypto.randomUUID()))
    const r = await pede('/api/account/forgot', { email: ' SSO@empresa.test ' })
    expect(r.status).toBe(202)
    expect(r.dados.email).toBe(true)
    expect(enviados).toHaveLength(1)
    expect(enviados[0]?.para).toBe('sso@empresa.test')
    // o token vai depois do #: não chega ao servidor nem ao Referer
    expect(enviados[0]?.texto).toContain('http://broto.test/redefinir-senha#t=')
    const token = tokenDo(enviados[0])
    expect(token.length).toBeGreaterThanOrEqual(43)

    expect((await pede('/api/account/reset', { token, senha: 'curta' })).status).toBe(400)
    const ok = await pede('/api/account/reset', { token, senha: 'senha-nova-boa' })
    expect(ok.status).toBe(200)
    // não abre sessão: a pessoa entra pelo caminho normal (com 2FA, se tiver)
    expect(ok.cookie).toBe('')
    const entrou = await pede('/api/account/sign-in', { email: 'sso@empresa.test', senha: 'senha-nova-boa' })
    expect(entrou.status).toBe(200)

    // uso único
    const deNovo = await pede('/api/account/reset', { token, senha: 'outra-senha-boa' })
    expect(deNovo.status).toBe(400)
    expect(deNovo.dados.erro).toContain('expired or was already used')
  }, 30_000)

  test('email without an account gets the same answer and no email', async () => {
    const antes = enviados.length
    const com = await pede('/api/account/forgot', { email: 'sso@empresa.test' }, '', '10.0.0.2')
    const sem = await pede('/api/account/forgot', { email: 'ninguem@empresa.test' }, '', '10.0.0.2')
    expect(sem.status).toBe(com.status)
    expect(sem.dados).toEqual(com.dados)
    expect(enviados.length).toBe(antes + 1)
  })

  test('new password closes the open sessions and the old link dies on a normal change', async () => {
    banco.createPerson('caio@empresa.test', 'Caio', await hashPassword('senha-antiga-1'))
    const dentro = await pede('/api/account/sign-in', { email: 'caio@empresa.test', senha: 'senha-antiga-1' })
    const cookie = dentro.cookie.split(';')[0] ?? ''
    await pede('/api/account/forgot', { email: 'caio@empresa.test' }, '', '10.0.0.3')
    const token = tokenDo(enviados.at(-1))
    expect((await pede('/api/account/reset', { token, senha: 'senha-nova-2' })).status).toBe(200)
    const sessao = await app.app.request('/api/account/sessions', { headers: { cookie } })
    expect(sessao.status).toBe(401)

    // pediu o link e depois trocou a senha estando dentro: o link deixa de valer
    const deNovo = await pede('/api/account/sign-in', { email: 'caio@empresa.test', senha: 'senha-nova-2' })
    const cookie2 = deNovo.cookie.split(';')[0] ?? ''
    await pede('/api/account/forgot', { email: 'caio@empresa.test' }, '', '10.0.0.3')
    const outro = tokenDo(enviados.at(-1))
    const troca = await pede(
      '/api/account/password',
      { atual: 'senha-nova-2', nova: 'senha-nova-3' },
      cookie2,
    )
    expect(troca.status).toBe(200)
    expect((await pede('/api/account/reset', { token: outro, senha: 'senha-nova-4' })).status).toBe(400)
  }, 30_000)

  test('limit: requests per email and wrong tokens per IP', async () => {
    banco.createPerson('dani@empresa.test', 'Dani', await hashPassword('qualquer-senha'))
    const ips = ['10.1.0.1', '10.1.0.2', '10.1.0.3', '10.1.0.4']
    const r = []
    for (const ip of ips)
      r.push((await pede('/api/account/forgot', { email: 'dani@empresa.test' }, '', ip)).status)
    expect(r).toEqual([202, 202, 202, 429])

    let ultimo = 0
    for (let i = 0; i <= cfg.LIMITE_TENTATIVAS; i++)
      ultimo = (
        await pede('/api/account/reset', { token: `chute-${i}`, senha: 'senha-boa-9' }, '', '10.2.0.1')
      ).status
    expect(ultimo).toBe(429)
  })

  test('the token never shows in the log', () => {
    const tokens = enviados.map(tokenDo).filter(Boolean)
    expect(tokens.length).toBeGreaterThan(3)
    const tudo = linhas.join('\n')
    for (const t of tokens) expect(tudo).not.toContain(t)
  })
})
