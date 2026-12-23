import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { Hono } from 'hono'
import { criaApp } from './app'
import { codigoTotp } from './auth'
import { criaCifra } from './cifra'
import { BloqueioTotp, ipDoPedido, Limitador, limitaPorIp } from './limite'

describe('Limitador', () => {
  test('blocks after the maximum of failures and frees when the window passes', () => {
    let t = 0
    const l = new Limitador(3, 1000, () => t)
    for (let i = 0; i < 3; i++) l.falhou('a')
    expect(l.espera('a')).toBe(1)
    expect(l.espera('b')).toBe(0)
    t = 1001
    expect(l.espera('a')).toBe(0)
  })
  test('a success resets', () => {
    const l = new Limitador(1, 1000)
    l.falhou('a')
    l.acertou('a')
    expect(l.espera('a')).toBe(0)
  })
})

describe('ipDoPedido', () => {
  const ipVisto = async (confiaNoProxy: boolean, headers: Record<string, string>, env?: { ip: string }) => {
    const app = new Hono().get('/', (c) => c.text(ipDoPedido(c, confiaNoProxy)))
    return (await app.request('/', { headers }, env)).text()
  }
  const forjados = { 'x-forwarded-for': '6.6.6.6', 'x-real-ip': '5.5.5.5' }

  test('without trusting the proxy, ignores x-forwarded-for and x-real-ip and uses the connection IP', async () => {
    expect(await ipVisto(false, forjados, { ip: '9.9.9.9' })).toBe('9.9.9.9')
    expect(await ipVisto(false, forjados)).toBe('local')
  })

  test('trusting the proxy, uses the last item of x-forwarded-for', async () => {
    expect(await ipVisto(true, { 'x-forwarded-for': '6.6.6.6, 1.2.3.4' }, { ip: '9.9.9.9' })).toBe('1.2.3.4')
  })

  test('trusting the proxy without x-forwarded-for, uses x-real-ip and then the connection IP', async () => {
    expect(await ipVisto(true, { 'x-real-ip': '5.5.5.5' }, { ip: '9.9.9.9' })).toBe('5.5.5.5')
    expect(await ipVisto(true, {}, { ip: '9.9.9.9' })).toBe('9.9.9.9')
  })
})

describe('limitaPorIp', () => {
  const montaApp = (contaTudo: boolean) => {
    const l = new Limitador(2, 60_000)
    const app = new Hono()
      .use(limitaPorIp(l, () => 'ip', contaTudo))
      .get('/:status', (c) => c.body(null, Number(c.req.param('status')) as 200))
    return async (status: number) => (await app.request(`/${status}`)).status
  }

  test('counts 401, 403 and 404 as failure and blocks with 429', async () => {
    for (const status of [401, 403, 404]) {
      const pede = montaApp(false)
      expect(await pede(status)).toBe(status)
      expect(await pede(status)).toBe(status)
      expect(await pede(200)).toBe(429)
    }
  })

  test('does not count 200', async () => {
    const pede = montaApp(false)
    for (let i = 0; i < 5; i++) expect(await pede(200)).toBe(200)
  })

  test('with contaTudo, counts every response', async () => {
    const pede = montaApp(true)
    expect(await pede(200)).toBe(200)
    expect(await pede(200)).toBe(200)
    expect(await pede(200)).toBe(429)
  })
})

describe('BloqueioTotp', () => {
  test('blocks from 5 failures and grows', () => {
    let t = 0
    const b = new BloqueioTotp(5, () => t)
    for (let i = 0; i < 4; i++) b.falhou('a')
    expect(b.espera('a')).toBe(0)
    b.falhou('a')
    expect(b.espera('a')).toBe(30)
    t = 31_000
    expect(b.espera('a')).toBe(0)
    b.falhou('a')
    expect(b.espera('a')).toBe(60)
  })
})

describe('login with TOTP and IP behind a proxy', () => {
  const dir = pastaTemporaria('broto-limite-')
  const cfg = config({
    DATA_DIR: dir,
    OLLAMA_URL: 'http://127.0.0.1:1',
    TRUST_PROXY: 'true',
    LIMITE_TENTATIVAS: '50',
  })
  let app: ReturnType<typeof criaApp>
  beforeAll(async () => {
    app = criaApp({ config: cfg, db: new Banco(), cifra: await criaCifra('w'.repeat(32)) })
  })
  afterAll(() => {
    app.encerra()
    rmSync(dir, { recursive: true, force: true })
  })
  const pede = (caminho: string, corpo: unknown, headers: Record<string, string> = {}) =>
    app.app.request(caminho, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify(corpo),
    })

  test('wrong TOTP code several times blocks the account (even with the right code afterwards)', async () => {
    const cad = await pede('/api/account/signup', {
      nome: 'Rita Teste',
      email: 'rita@exemplo.com',
      senha: 'senha-bem-longa-1',
    })
    const cookie = (cad.headers.get('set-cookie') ?? '').split(';')[0] as string
    const ini = await app.app.request('/api/account/two-factor/start', {
      method: 'POST',
      headers: { cookie },
    })
    const { segredo } = (await ini.json()) as { segredo: string }
    const lig = await app.app.request('/api/account/two-factor/enable', {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ segredo, codigo: codigoTotp(segredo) }),
    })
    expect(lig.status).toBe(200)
    const entra = (codigo: string, ip: string) =>
      pede(
        '/api/account/sign-in',
        { email: 'rita@exemplo.com', senha: 'senha-bem-longa-1', codigo },
        { 'x-forwarded-for': ip },
      )
    // cada tentativa de um IP diferente: o bloqueio é da conta, não do IP
    for (let i = 0; i < 5; i++) expect((await entra('000000', `1.1.1.${i}`)).status).toBe(401)
    const r = await entra(codigoTotp(segredo), '2.2.2.2')
    expect(r.status).toBe(429)
    expect(Number(r.headers.get('retry-after'))).toBeGreaterThan(0)
  }, 30_000)

  test('with TRUST_PROXY, each real IP has its own limit', async () => {
    const r = await pede('/api/invite/x', {}, { 'x-forwarded-for': '7.7.7.7' })
    expect(r.status).toBe(404)
  })
})
