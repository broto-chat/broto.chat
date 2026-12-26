/**
 * Contas Claude por login (ADR 0053): o `claude` faz o login e guarda o próprio login numa pasta
 * por conta. Aqui o `claude` é um falso; o servidor só repassa o código e confere o status.
 */

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { existsSync, readdirSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'
import {
  accountEnvironment,
  LoginsClaude,
  loginAddress,
  type Run,
  readStatus,
  validCode,
} from './loginClaude'

setDefaultTimeout(30_000)

describe('loose rules', () => {
  test('the claude environment carries no other login', () => {
    const env = accountEnvironment('/dados/contas-ia/x', {
      PATH: '/bin',
      HOME: '/root',
      ANTHROPIC_API_KEY: 'sk',
      ANTHROPIC_AUTH_TOKEN: 't',
      ANTHROPIC_BASE_URL: 'http://outro',
      CLAUDE_CODE_OAUTH_TOKEN: 'o',
      CLAUDE_CODE_OAUTH_REFRESH_TOKEN: 'r',
      CLAUDE_CODE_USE_BEDROCK: '1',
      CLAUDE_CODE_USE_VERTEX: '1',
      CLAUDE_CODE_HOST_CREDS_FILE: '/x',
      CLAUDE_CONFIG_DIR: '/outra',
      USE_STAGING_OAUTH: '1',
      CLAUDE_CODE_CUSTOM_OAUTH_URL: 'http://x',
      CLAUDE_SECURESTORAGE_CONFIG_DIR: '/y',
    })
    expect(env).toEqual({
      PATH: '/bin',
      HOME: '/root',
      CLAUDE_CONFIG_DIR: '/dados/contas-ia/x',
      BROWSER: 'none',
    })
  })

  test('status: only subscription login, with exit 0, account', () => {
    const ok = JSON.stringify({
      loggedIn: true,
      authMethod: 'claude.ai',
      email: 'a@b.co',
      subscriptionType: 'max',
    })
    expect(readStatus(0, ok)).toEqual({ logado: true, email: 'a@b.co', plano: 'max' })
    expect(readStatus(1, ok).logado).toBe(false)
    expect(readStatus(0, JSON.stringify({ loggedIn: true, authMethod: 'api_key' })).logado).toBe(false)
    expect(readStatus(0, JSON.stringify({ loggedIn: false })).logado).toBe(false)
    expect(readStatus(0, 'not json').incerto).toBe(true)
    expect(readStatus(0, '{}').incerto).toBe(true)
    expect(
      readStatus(0, JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', email: 'sem arroba' })).email,
    ).toBe(undefined)
  })

  test('status explains why the account is not valid', () => {
    expect(readStatus(0, JSON.stringify({ loggedIn: false })).motivo).toContain('signed out')
    expect(readStatus(0, JSON.stringify({ loggedIn: true, authMethod: 'api_key' })).motivo).toContain(
      'another method',
    )
    expect(readStatus(0, JSON.stringify({ loggedIn: true, authMethod: 'claude.ai' })).motivo).toBeUndefined()
  })

  test('the sign-in address only counts if it is Anthropic', () => {
    expect(loginAddress('Abra:\n\x1b[1mhttps://claude.ai/oauth/authorize?x=1\x1b[0m\n')).toBe(
      'https://claude.ai/oauth/authorize?x=1',
    )
    expect(loginAddress('Abra: https://console.anthropic.com/login?a=b')).toBe(
      'https://console.anthropic.com/login?a=b',
    )
    expect(loginAddress('Abra: https://claude.ai.golpe.com/oauth')).toBe('')
    expect(loginAddress('Abra: https://golpe.com/claude.ai/oauth')).toBe('')
    expect(loginAddress('Abra: http://claude.ai/oauth')).toBe('')
  })

  test('code: one line, no spaces or control characters, up to 2000', () => {
    expect(validCode('  abc#def  ')).toBe('abc#def')
    expect(validCode('')).toBe(null)
    expect(validCode('a b')).toBe(null)
    expect(validCode('a\nrm -rf')).toBe(null)
    expect(validCode('x'.repeat(2001))).toBe(null)
  })
})

/** Um `claude` falso: aceita o código `bom#...`, guarda o login por pasta e responde o status. */
function fakeClaude() {
  const signedIn = new Map<string, string>()
  const calls: string[][] = []
  const execute: Run = (args, env) => {
    calls.push(args)
    const folder = env.CLAUDE_CONFIG_DIR ?? ''
    let output = ''
    let finish: (n: number) => void = () => {}
    const end = new Promise<number>((r) => {
      finish = r
    })
    const action = args.slice(1, 3).join(' ')
    if (action === 'auth login') {
      setTimeout(() => {
        output = `Abra no navegador:\n\x1b[1mhttps://claude.ai/oauth/authorize?code=true&state=abc\x1b[0m\nPaste code here if prompted > `
      }, 20)
    } else if (action === 'auth status') {
      const email = signedIn.get(folder)
      output = JSON.stringify(
        email
          ? { loggedIn: true, authMethod: 'claude.ai', email, subscriptionType: 'max' }
          : { loggedIn: false },
      )
      setTimeout(() => finish(email ? 0 : 1), 5)
    } else if (action === 'auth logout') {
      signedIn.delete(folder)
      setTimeout(() => finish(0), 5)
    }
    return {
      escreve: (t) => {
        const code = t.trim()
        if (code.startsWith('bom#')) signedIn.set(folder, code.slice(4))
        setTimeout(() => finish(code.startsWith('bom#') ? 0 : 1), 5)
      },
      mata: () => finish(143),
      saida: () => output,
      fim: end,
    }
  }
  return { executa: execute, logados: signedIn, chamadas: calls }
}

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

describe('Claude accounts by login', () => {
  const dir = temporaryFolder('broto-login-claude-')
  const cfg = config({
    DATA_DIR: dir,
    OLLAMA_URL: 'http://127.0.0.1:1',
    PUBLIC_URL: 'http://broto.test',
    CADASTRO_ABERTO: 'true',
    LIMITE_TENTATIVAS: '1000',
  })
  const fake = fakeClaude()
  let n = 0
  const logins = new LoginsClaude({
    dataDir: dir,
    bin: 'claude',
    executa: fake.executa,
    novoId: () => `e${++n}`,
  })
  let app: ReturnType<typeof createApp>
  let ws = ''

  const person = () => {
    let cookie = ''
    return async (method: string, path: string, body?: unknown) => {
      const r = await app.app.request(path, {
        method: method,
        headers: { 'content-type': 'application/json', cookie },
        ...(body ? { body: JSON.stringify(body) } : {}),
      })
      const sc = r.headers.get('set-cookie')
      if (sc) cookie = sc.split(';')[0] ?? ''
      const text = await r.text()
      let data: Json = null
      try {
        data = JSON.parse(text)
      } catch {}
      return { status: r.status, dados: data, texto: text }
    }
  }
  const owner = person()
  const base = () => `/api/w/${ws}/ai-accounts`

  beforeAll(async () => {
    app = createApp({
      config: cfg,
      db: new Db(),
      cifra: await createCipher('s'.repeat(32)),
      loginsClaude: logins,
    })
    ws = (
      await owner('POST', '/api/account/signup', {
        nome: 'Dona',
        email: 'dona@login.test',
        senha: 'senha-bem-longa-1',
      })
    ).dados.workspaces[0].id
  })
  afterAll(() => {
    app.encerra()
    rmSync(dir, { recursive: true, force: true })
  })

  test('a Claude account is not created without login', async () => {
    const r = await owner('POST', base(), { provedor: 'claude-code', apelido: 'Sem login' })
    expect(r.status).toBe(400)
  })

  test('signs in through the Anthropic address, pastes the code and becomes an account with email and plan', async () => {
    const e = await owner('POST', `${base()}/claude/sign-in`, {})
    expect(e.status).toBe(201)
    expect(e.dados.url).toBe('https://claude.ai/oauth/authorize?code=true&state=abc')
    const r = await owner('POST', `${base()}/claude/logins/${e.dados.id}/code`, { codigo: 'bom#ana@x.co' })
    expect(r.status).toBe(201)
    expect(r.dados).toMatchObject({
      provedor: 'claude-code',
      email: 'ana@x.co',
      plano: 'max',
      estado: 'active',
    })
    expect(r.dados.apelido).toBe('Claude')
    expect(r.dados.agentesMovidos.map((x: Json) => x.nome)).toEqual(['Seiva'])
    const folder = join(dir, 'contas-ia', r.dados.id)
    expect(existsSync(folder)).toBe(true)
    expect(statSync(folder).mode & 0o777).toBe(0o700)
    expect((await logins.status(folder)).logado).toBe(true)
    expect(JSON.stringify(r.dados)).not.toContain('bom#')
    // a entrada acabou: o mesmo código não serve de novo
    expect((await owner('GET', `${base()}/claude/logins/${e.dados.id}`)).status).toBe(404)
  })

  test('the default name of a Claude account never takes anything from the email', async () => {
    const e = await owner('POST', `${base()}/claude/sign-in`, {})
    const r = await owner('POST', `${base()}/claude/logins/${e.dados.id}/code`, {
      codigo: 'bom#bruna.souza@x.co',
    })
    expect(r.status).toBe(201)
    expect(r.dados.apelido).toBe('Claude 2')
    const audit = await owner('GET', `/api/w/${ws}/audit`)
    expect(audit.status).toBe(200)
    expect(audit.texto).toContain('Conectou a conta Claude Claude 2')
    expect(audit.texto).not.toContain('bruna')
    await owner('DELETE', `${base()}/${r.dados.id}`)
  })

  test('the same Claude account twice is refused and the new folder disappears', async () => {
    const folders = readdirSync(join(dir, 'contas-ia')).length
    const e = await owner('POST', `${base()}/claude/sign-in`, {})
    const r = await owner('POST', `${base()}/claude/logins/${e.dados.id}/code`, { codigo: 'bom#ANA@x.co' })
    expect(r.status).toBe(409)
    expect(readdirSync(join(dir, 'contas-ia')).length).toBe(folders)
  })

  test('code refused by Anthropic: failure, no account and no folder', async () => {
    const before = (await owner('GET', base())).dados.length
    const folders = readdirSync(join(dir, 'contas-ia')).length
    const e = await owner('POST', `${base()}/claude/sign-in`, {})
    const r = await owner('POST', `${base()}/claude/logins/${e.dados.id}/code`, { codigo: 'ruim' })
    expect(r.status).toBe(400)
    expect((await owner('GET', base())).dados.length).toBe(before)
    expect(readdirSync(join(dir, 'contas-ia')).length).toBe(folders)
  })

  test('code with a space or line break does not even reach claude', async () => {
    const e = await owner('POST', `${base()}/claude/sign-in`, {})
    const r = await owner('POST', `${base()}/claude/logins/${e.dados.id}/code`, { codigo: 'bom#a\nb' })
    expect(r.status).toBe(400)
    // a entrada continua esperando o código certo
    expect((await owner('GET', `${base()}/claude/logins/${e.dados.id}`)).dados.estado).toBe(
      'esperando-codigo',
    )
    await owner('DELETE', `${base()}/claude/logins/${e.dados.id}`)
  })

  test('another person neither sees nor continues the sign-in', async () => {
    const other = person()
    await other('POST', '/api/account/signup', {
      nome: 'Outra',
      email: 'outra@login.test',
      senha: 'senha-bem-longa-1',
    })
    const e = await owner('POST', `${base()}/claude/sign-in`, {})
    expect((await other('GET', `${base()}/claude/logins/${e.dados.id}`)).status).toBe(404)
    await owner('DELETE', `${base()}/claude/logins/${e.dados.id}`)
  })

  test('login that dropped becomes invalid; signing in again makes it active in the same folder', async () => {
    const account = (await owner('GET', base())).dados.find((x: Json) => x.email === 'ana@x.co')
    const folder = join(dir, 'contas-ia', account.id)
    fake.logados.delete(folder)
    expect((await logins.status(folder)).logado).toBe(false)
    const e = await owner('POST', `${base()}/claude/sign-in`, { contaId: account.id })
    const r = await owner('POST', `${base()}/claude/logins/${e.dados.id}/code`, { codigo: 'bom#ana@x.co' })
    expect(r.status).toBe(200)
    expect(r.dados).toMatchObject({ id: account.id, estado: 'active' })
    expect(fake.logados.get(folder)).toBe('ana@x.co')
  })

  test('the reason stays on the account while it is refused and disappears when it comes back', async () => {
    const account = (await owner('GET', base())).dados.find((x: Json) => x.email === 'ana@x.co')
    // a conferência marca recusada com o motivo do `claude`; entrar de novo limpa
    fake.logados.delete(join(dir, 'contas-ia', account.id))
    const e = await owner('POST', `${base()}/claude/sign-in`, { contaId: account.id })
    const r = await owner('POST', `${base()}/claude/logins/${e.dados.id}/code`, { codigo: 'bom#ana@x.co' })
    expect(r.dados.estado).toBe('active')
    expect(r.dados.motivo ?? null).toBeNull()
  })

  test('at most four sign-ins at the same time', async () => {
    const ids: string[] = []
    let lastOne = 0
    for (let i = 0; i < 5; i++) {
      const r = await owner('POST', `${base()}/claude/sign-in`, {})
      lastOne = r.status
      if (r.status === 201) ids.push(r.dados.id)
    }
    expect(ids.length).toBe(4)
    expect(lastOne).toBe(409)
    for (const id of ids) await owner('DELETE', `${base()}/claude/logins/${id}`)
  })
})
