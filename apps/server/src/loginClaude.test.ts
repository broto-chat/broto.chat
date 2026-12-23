/**
 * Contas Claude por login (ADR 0053): o `claude` faz o login e guarda o próprio login numa pasta
 * por conta. Aqui o `claude` é um falso; o servidor só repassa o código e confere o status.
 */

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { existsSync, readdirSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { criaApp } from './app'
import { criaCifra } from './cifra'
import {
  ambienteDaConta,
  codigoValido,
  type Executa,
  enderecoDeEntrada,
  LoginsClaude,
  leStatus,
} from './loginClaude'

setDefaultTimeout(30_000)

describe('loose rules', () => {
  test('the claude environment carries no other login', () => {
    const env = ambienteDaConta('/dados/contas-ia/x', {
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
    expect(leStatus(0, ok)).toEqual({ logado: true, email: 'a@b.co', plano: 'max' })
    expect(leStatus(1, ok).logado).toBe(false)
    expect(leStatus(0, JSON.stringify({ loggedIn: true, authMethod: 'api_key' })).logado).toBe(false)
    expect(leStatus(0, JSON.stringify({ loggedIn: false })).logado).toBe(false)
    expect(leStatus(0, 'not json').incerto).toBe(true)
    expect(leStatus(0, '{}').incerto).toBe(true)
    expect(
      leStatus(0, JSON.stringify({ loggedIn: true, authMethod: 'claude.ai', email: 'sem arroba' })).email,
    ).toBe(undefined)
  })

  test('status explains why the account is not valid', () => {
    expect(leStatus(0, JSON.stringify({ loggedIn: false })).motivo).toContain('signed out')
    expect(leStatus(0, JSON.stringify({ loggedIn: true, authMethod: 'api_key' })).motivo).toContain(
      'another method',
    )
    expect(leStatus(0, JSON.stringify({ loggedIn: true, authMethod: 'claude.ai' })).motivo).toBeUndefined()
  })

  test('the sign-in address only counts if it is Anthropic', () => {
    expect(enderecoDeEntrada('Abra:\n\x1b[1mhttps://claude.ai/oauth/authorize?x=1\x1b[0m\n')).toBe(
      'https://claude.ai/oauth/authorize?x=1',
    )
    expect(enderecoDeEntrada('Abra: https://console.anthropic.com/login?a=b')).toBe(
      'https://console.anthropic.com/login?a=b',
    )
    expect(enderecoDeEntrada('Abra: https://claude.ai.golpe.com/oauth')).toBe('')
    expect(enderecoDeEntrada('Abra: https://golpe.com/claude.ai/oauth')).toBe('')
    expect(enderecoDeEntrada('Abra: http://claude.ai/oauth')).toBe('')
  })

  test('code: one line, no spaces or control characters, up to 2000', () => {
    expect(codigoValido('  abc#def  ')).toBe('abc#def')
    expect(codigoValido('')).toBe(null)
    expect(codigoValido('a b')).toBe(null)
    expect(codigoValido('a\nrm -rf')).toBe(null)
    expect(codigoValido('x'.repeat(2001))).toBe(null)
  })
})

/** Um `claude` falso: aceita o código `bom#...`, guarda o login por pasta e responde o status. */
function claudeFalso() {
  const logados = new Map<string, string>()
  const chamadas: string[][] = []
  const executa: Executa = (args, env) => {
    chamadas.push(args)
    const pasta = env.CLAUDE_CONFIG_DIR ?? ''
    let saida = ''
    let termina: (n: number) => void = () => {}
    const fim = new Promise<number>((r) => {
      termina = r
    })
    const acao = args.slice(1, 3).join(' ')
    if (acao === 'auth login') {
      setTimeout(() => {
        saida = `Abra no navegador:\n\x1b[1mhttps://claude.ai/oauth/authorize?code=true&state=abc\x1b[0m\nPaste code here if prompted > `
      }, 20)
    } else if (acao === 'auth status') {
      const email = logados.get(pasta)
      saida = JSON.stringify(
        email
          ? { loggedIn: true, authMethod: 'claude.ai', email, subscriptionType: 'max' }
          : { loggedIn: false },
      )
      setTimeout(() => termina(email ? 0 : 1), 5)
    } else if (acao === 'auth logout') {
      logados.delete(pasta)
      setTimeout(() => termina(0), 5)
    }
    return {
      escreve: (t) => {
        const codigo = t.trim()
        if (codigo.startsWith('bom#')) logados.set(pasta, codigo.slice(4))
        setTimeout(() => termina(codigo.startsWith('bom#') ? 0 : 1), 5)
      },
      mata: () => termina(143),
      saida: () => saida,
      fim,
    }
  }
  return { executa, logados, chamadas }
}

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

describe('Claude accounts by login', () => {
  const dir = pastaTemporaria('broto-login-claude-')
  const cfg = config({
    DATA_DIR: dir,
    OLLAMA_URL: 'http://127.0.0.1:1',
    PUBLIC_URL: 'http://broto.test',
    CADASTRO_ABERTO: 'true',
    LIMITE_TENTATIVAS: '1000',
  })
  const falso = claudeFalso()
  let n = 0
  const logins = new LoginsClaude({
    dataDir: dir,
    bin: 'claude',
    executa: falso.executa,
    novoId: () => `e${++n}`,
  })
  let app: ReturnType<typeof criaApp>
  let ws = ''

  const pessoa = () => {
    let cookie = ''
    return async (metodo: string, caminho: string, corpo?: unknown) => {
      const r = await app.app.request(caminho, {
        method: metodo,
        headers: { 'content-type': 'application/json', cookie },
        ...(corpo ? { body: JSON.stringify(corpo) } : {}),
      })
      const sc = r.headers.get('set-cookie')
      if (sc) cookie = sc.split(';')[0] ?? ''
      const texto = await r.text()
      let dados: Json = null
      try {
        dados = JSON.parse(texto)
      } catch {}
      return { status: r.status, dados, texto }
    }
  }
  const dona = pessoa()
  const base = () => `/api/w/${ws}/ai-accounts`

  beforeAll(async () => {
    app = criaApp({
      config: cfg,
      db: new Banco(),
      cifra: await criaCifra('s'.repeat(32)),
      loginsClaude: logins,
    })
    ws = (
      await dona('POST', '/api/account/signup', {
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
    const r = await dona('POST', base(), { provedor: 'claude-code', apelido: 'Sem login' })
    expect(r.status).toBe(400)
  })

  test('signs in through the Anthropic address, pastes the code and becomes an account with email and plan', async () => {
    const e = await dona('POST', `${base()}/claude/sign-in`, {})
    expect(e.status).toBe(201)
    expect(e.dados.url).toBe('https://claude.ai/oauth/authorize?code=true&state=abc')
    const r = await dona('POST', `${base()}/claude/logins/${e.dados.id}/code`, { codigo: 'bom#ana@x.co' })
    expect(r.status).toBe(201)
    expect(r.dados).toMatchObject({
      provedor: 'claude-code',
      email: 'ana@x.co',
      plano: 'max',
      estado: 'active',
    })
    expect(r.dados.apelido).toBe('Claude ana')
    const pasta = join(dir, 'contas-ia', r.dados.id)
    expect(existsSync(pasta)).toBe(true)
    expect(statSync(pasta).mode & 0o777).toBe(0o700)
    expect((await logins.status(pasta)).logado).toBe(true)
    expect(JSON.stringify(r.dados)).not.toContain('bom#')
    // a entrada acabou: o mesmo código não serve de novo
    expect((await dona('GET', `${base()}/claude/logins/${e.dados.id}`)).status).toBe(404)
  })

  test('the same Claude account twice is refused and the new folder disappears', async () => {
    const pastas = readdirSync(join(dir, 'contas-ia')).length
    const e = await dona('POST', `${base()}/claude/sign-in`, {})
    const r = await dona('POST', `${base()}/claude/logins/${e.dados.id}/code`, { codigo: 'bom#ANA@x.co' })
    expect(r.status).toBe(409)
    expect(readdirSync(join(dir, 'contas-ia')).length).toBe(pastas)
  })

  test('code refused by Anthropic: failure, no account and no folder', async () => {
    const antes = (await dona('GET', base())).dados.length
    const pastas = readdirSync(join(dir, 'contas-ia')).length
    const e = await dona('POST', `${base()}/claude/sign-in`, {})
    const r = await dona('POST', `${base()}/claude/logins/${e.dados.id}/code`, { codigo: 'ruim' })
    expect(r.status).toBe(400)
    expect((await dona('GET', base())).dados.length).toBe(antes)
    expect(readdirSync(join(dir, 'contas-ia')).length).toBe(pastas)
  })

  test('code with a space or line break does not even reach claude', async () => {
    const e = await dona('POST', `${base()}/claude/sign-in`, {})
    const r = await dona('POST', `${base()}/claude/logins/${e.dados.id}/code`, { codigo: 'bom#a\nb' })
    expect(r.status).toBe(400)
    // a entrada continua esperando o código certo
    expect((await dona('GET', `${base()}/claude/logins/${e.dados.id}`)).dados.estado).toBe('esperando-codigo')
    await dona('DELETE', `${base()}/claude/logins/${e.dados.id}`)
  })

  test('another person neither sees nor continues the sign-in', async () => {
    const outra = pessoa()
    await outra('POST', '/api/account/signup', {
      nome: 'Outra',
      email: 'outra@login.test',
      senha: 'senha-bem-longa-1',
    })
    const e = await dona('POST', `${base()}/claude/sign-in`, {})
    expect((await outra('GET', `${base()}/claude/logins/${e.dados.id}`)).status).toBe(404)
    await dona('DELETE', `${base()}/claude/logins/${e.dados.id}`)
  })

  test('login that dropped becomes invalid; signing in again makes it active in the same folder', async () => {
    const conta = (await dona('GET', base())).dados.find((x: Json) => x.email === 'ana@x.co')
    const pasta = join(dir, 'contas-ia', conta.id)
    falso.logados.delete(pasta)
    expect((await logins.status(pasta)).logado).toBe(false)
    const e = await dona('POST', `${base()}/claude/sign-in`, { contaId: conta.id })
    const r = await dona('POST', `${base()}/claude/logins/${e.dados.id}/code`, { codigo: 'bom#ana@x.co' })
    expect(r.status).toBe(200)
    expect(r.dados).toMatchObject({ id: conta.id, estado: 'active' })
    expect(falso.logados.get(pasta)).toBe('ana@x.co')
  })

  test('the reason stays on the account while it is refused and disappears when it comes back', async () => {
    const conta = (await dona('GET', base())).dados.find((x: Json) => x.email === 'ana@x.co')
    // a conferência marca recusada com o motivo do `claude`; entrar de novo limpa
    falso.logados.delete(join(dir, 'contas-ia', conta.id))
    const e = await dona('POST', `${base()}/claude/sign-in`, { contaId: conta.id })
    const r = await dona('POST', `${base()}/claude/logins/${e.dados.id}/code`, { codigo: 'bom#ana@x.co' })
    expect(r.dados.estado).toBe('active')
    expect(r.dados.motivo ?? null).toBeNull()
  })

  test('at most four sign-ins at the same time', async () => {
    const ids: string[] = []
    let ultima = 0
    for (let i = 0; i < 5; i++) {
      const r = await dona('POST', `${base()}/claude/sign-in`, {})
      ultima = r.status
      if (r.status === 201) ids.push(r.dados.id)
    }
    expect(ids.length).toBe(4)
    expect(ultima).toBe(409)
    for (const id of ids) await dona('DELETE', `${base()}/claude/logins/${id}`)
  })
})
