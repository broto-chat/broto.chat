import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { criaApp } from './app'
import { criaCifra } from './cifra'

const dir = pastaTemporaria('broto-sso-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
let app: ReturnType<typeof criaApp>
const banco = new Banco()
/** DNS de mentira para a prova de domínio: nome → registros TXT */
const dns = new Map<string, string[][]>()

beforeAll(async () => {
  app = criaApp({
    config: cfg,
    db: banco,
    cifra: await criaCifra('z'.repeat(32)),
    txt: async (nome) => dns.get(nome) ?? [],
  })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

/** Um navegador de teste: guarda os cookies pelo nome, como um de verdade. */
const navegador = () => {
  const potes = new Map<string, string>()
  const pega = (r: Response) => {
    for (const sc of r.headers.getSetCookie()) {
      const [par = ''] = sc.split(';')
      const [nome = '', valor = ''] = par.split('=')
      if (valor && !/max-age=0/i.test(sc)) potes.set(nome, valor)
      else potes.delete(nome)
    }
  }
  const cookie = () => [...potes].map(([k, v]) => `${k}=${v}`).join('; ')
  const vai = async (
    metodo: string,
    caminho: string,
    corpo?: unknown,
  ): Promise<{ status: number; dados: Json; onde: string; cookies: string }> => {
    const r = await app.app.request(caminho, {
      method: metodo,
      headers: { 'content-type': 'application/json', cookie: cookie() },
      ...(corpo ? { body: JSON.stringify(corpo) } : {}),
    })
    pega(r)
    const tipo = r.headers.get('content-type') ?? ''
    return {
      status: r.status,
      dados: tipo.includes('json') ? await r.json() : await r.text(),
      onde: decodeURIComponent(r.headers.get('location') ?? ''),
      cookies: r.headers.getSetCookie().join('\n'),
    }
  }
  return Object.assign(vai, { cookie })
}

const eu = navegador()
let ws = ''

// ---- um provedor OIDC de mentira, com chave RSA de verdade
const par = (await crypto.subtle.generateKey(
  {
    name: 'RSASSA-PKCS1-v1_5',
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: 'SHA-256',
  },
  true,
  ['sign', 'verify'],
)) as CryptoKeyPair
const jwk = { ...(await crypto.subtle.exportKey('jwk', par.publicKey)), kid: 'k1', use: 'sig', alg: 'RS256' }
const b64 = (x: unknown) => Buffer.from(typeof x === 'string' ? x : JSON.stringify(x)).toString('base64url')
const assina = async (claims: Record<string, unknown>) => {
  const corpo = `${b64({ alg: 'RS256', kid: 'k1', typ: 'JWT' })}.${b64(claims)}`
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', par.privateKey, new TextEncoder().encode(corpo))
  return `${corpo}.${Buffer.from(sig).toString('base64url')}`
}
let proximo: Record<string, unknown> = {}
let desafio = ''
let porta = 0
const idp: ReturnType<typeof Bun.serve> = Bun.serve({
  port: 0,
  async fetch(r): Promise<Response> {
    const u = new URL(r.url)
    const base = `http://127.0.0.1:${porta}`
    if (u.pathname === '/.well-known/openid-configuration')
      return Response.json({
        issuer: base,
        authorization_endpoint: `${base}/auth`,
        token_endpoint: `${base}/token`,
        jwks_uri: `${base}/jwks`,
      })
    if (u.pathname === '/jwks') return Response.json({ keys: [jwk] })
    if (u.pathname === '/token') {
      const f = new URLSearchParams(await r.text())
      const conta = Buffer.from(
        await crypto.subtle.digest('SHA-256', new TextEncoder().encode(f.get('code_verifier') ?? '')),
      ).toString('base64url')
      if (conta !== desafio || f.get('client_secret') !== 'segredo-do-cliente')
        return Response.json({ error: 'invalid_grant' }, { status: 400 })
      const agora = Math.floor(Date.now() / 1000)
      return Response.json({
        id_token: await assina({ iss: base, aud: 'broto', iat: agora, exp: agora + 300, ...proximo }),
      })
    }
    return new Response('?', { status: 404 })
  },
})
porta = idp.port ?? 0
afterAll(() => idp.stop(true))

/** Começa o login como um navegador: guarda o cookie que prende o state (#688). */
const comeca = async (cookie = '', extra = '') => {
  const ini = await app.app.request(`/api/sso/${ws}/start${extra}`, { headers: { cookie } })
  const ida = new URL(ini.headers.get('location') ?? '')
  desafio = ida.searchParams.get('code_challenge') ?? ''
  const preso = (ini.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
  return { ida, preso, state: ida.searchParams.get('state') ?? '', nonce: ida.searchParams.get('nonce') }
}
const volta = (state: string, cookie: string) =>
  app.app.request(`/api/sso/${ws}/callback?code=abc&state=${state}`, { headers: { cookie } })
/** Prova o domínio no DNS de mentira. */
const prova = async (quem: ReturnType<typeof navegador>, w: string, dominio: string) => {
  const lista = (await quem('GET', `/api/w/${w}/sso/domains`)).dados as Json[]
  const x = lista.find((y) => y.dominio === dominio)
  dns.set(x.registro, [[x.valor]])
  return quem('POST', `/api/w/${w}/sso/domains/verify`, { dominio })
}

describe('SSO (OIDC)', () => {
  let setor = ''
  test('signs in through the provider, becomes a member, groups become departments and password stops working', async () => {
    const r = await eu('POST', '/api/account/signup', {
      nome: 'Rita',
      email: 'rita@acme.com',
      senha: '12345678',
    })
    ws = r.dados.workspaces[0].id
    setor = (await eu('POST', `/api/w/${ws}/departments`, { nome: 'Vendas' })).dados.id
    const emissor = `http://127.0.0.1:${idp.port}`
    expect((await eu('POST', `/api/w/${ws}/sso/test`, { emissor })).dados.ok).toBe(true)
    expect(
      (await eu('PUT', `/api/w/${ws}/sso/secret`, { valor: 'segredo-do-cliente' })).dados.segredoGuardado,
    ).toBe(true)
    const aj = await eu('PATCH', `/api/w/${ws}`, {
      ajustes: {
        sso: {
          ativo: true,
          emissor,
          clienteId: 'broto',
          dominios: ['acme.com'],
          exigir: true,
          provisionar: true,
          cargoPadrao: 'membro',
          grupos: [{ grupo: 'vendas', cargoTimeId: null, setorId: setor }],
        },
        visibilidade: 'setores',
      },
    })
    expect(aj.status).toBe(200)
    // sem prova de domínio, o domínio não exige SSO nem aparece na descoberta
    expect((await eu('GET', '/api/sso/discover?email=ze@acme.com')).dados).toEqual([])
    const semRegistro = await eu('POST', `/api/w/${ws}/sso/domains/verify`, { dominio: 'acme.com' })
    expect(semRegistro.status).toBe(400)
    expect((await prova(eu, ws, 'acme.com')).dados.provado).toBe(true)
    const desc = await eu('GET', '/api/sso/discover?email=ze@acme.com')
    expect(desc.dados[0].id).toBe(ws)

    const ze = navegador()
    const { ida, preso } = await comeca()
    expect(ida.pathname).toBe('/auth')
    expect(preso).toStartWith('broto_sso_')
    proximo = {
      sub: 'u-ze',
      email: 'ze@acme.com',
      email_verified: true,
      name: 'Zé Souza',
      nonce: ida.searchParams.get('nonce'),
      groups: ['vendas'],
    }
    const v = await volta(ida.searchParams.get('state') ?? '', preso)
    expect(v.headers.get('location')).toContain(`/w/${ws}`)
    const cookie = (v.headers.get('set-cookie') ?? '').match(/broto_sessao=[^;]+/)?.[0] ?? ''
    expect(cookie).not.toBe('')
    const painel = await app.app.request(`/api/w/${ws}`, { headers: { cookie } })
    expect(painel.status).toBe(200)
    const pd = (await painel.json()) as Json
    expect(pd.cargo).toBe('member')
    expect(pd.escopo).toBe('setores')
    expect(pd.setores.map((s: Json) => s.id)).toEqual([setor])
    expect(pd.workspace.ajustes.sso.clienteId).toBe('')
    // o mesmo state não serve duas vezes
    const de_novo = await volta(ida.searchParams.get('state') ?? '', preso)
    expect(de_novo.headers.get('location')).toContain('/entrar?erro=')
    const senha = await ze('POST', '/api/account/sign-in', { email: 'ze@acme.com', senha: 'qualquer' })
    expect(senha.status).toBe(403)
  })

  test('email_verified missing, false or odd does not get in', async () => {
    for (const ev of [undefined, false, 'false', 'sim', 1]) {
      const { ida, preso } = await comeca()
      proximo = {
        sub: 'u-nv',
        email: 'nv@acme.com',
        email_verified: ev,
        nonce: ida.searchParams.get('nonce'),
      }
      const v = await volta(ida.searchParams.get('state') ?? '', preso)
      expect(v.headers.get('location')).toContain('/entrar?erro=')
      expect(decodeURIComponent(v.headers.get('location') ?? '')).toContain('email not verified')
    }
  })

  test('email_verified "true" (text) is accepted, as Cognito sends it', async () => {
    const { ida, preso } = await comeca()
    proximo = {
      sub: 'u-txt',
      email: 'txt@acme.com',
      email_verified: 'true',
      nonce: ida.searchParams.get('nonce'),
    }
    const v = await volta(ida.searchParams.get('state') ?? '', preso)
    expect(v.headers.get('location')).toContain(`/w/${ws}`)
  })

  test('swapped nonce or outside domain do not get in', async () => {
    const { ida, preso } = await comeca()
    proximo = { sub: 'u-x', email: 'x@acme.com', nonce: 'outro' }
    const v = await volta(ida.searchParams.get('state') ?? '', preso)
    expect(decodeURIComponent(v.headers.get('location') ?? '')).toContain('nonce')

    const { ida: ida2, preso: preso2 } = await comeca()
    proximo = { sub: 'u-y', email: 'y@fora.com', email_verified: true, nonce: ida2.searchParams.get('nonce') }
    const v2 = await volta(ida2.searchParams.get('state') ?? '', preso2)
    expect(decodeURIComponent(v2.headers.get('location') ?? '')).toContain('is not from a domain')
  })
})

describe('SSO only gets into an account linked to it (#688)', () => {
  /** Mal cria o próprio workspace e liga SSO com o provedor dele. */
  const mal = navegador()
  let wsMal = ''
  const ligaSsoDoMal = async (dominio: string) => {
    const sso = (await mal('GET', `/api/w/${wsMal}`)).dados.workspace.ajustes.sso
    await mal('PUT', `/api/w/${wsMal}/sso/secret`, { valor: 'segredo-do-cliente' })
    return mal('PATCH', `/api/w/${wsMal}`, {
      ajustes: {
        sso: {
          ...sso,
          ativo: true,
          emissor: `http://127.0.0.1:${idp.port}`,
          clienteId: 'broto',
          dominios: [dominio],
          provisionar: true,
        },
      },
    })
  }
  const loginNoMal = async (email: string, sub = 'u-mal') => {
    const ini = await app.app.request(`/api/sso/${wsMal}/start`)
    const ida = new URL(ini.headers.get('location') ?? '')
    desafio = ida.searchParams.get('code_challenge') ?? ''
    const preso = (ini.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    proximo = { sub, email, email_verified: true, nonce: ida.searchParams.get('nonce') }
    return app.app.request(`/api/sso/${wsMal}/callback?code=abc&state=${ida.searchParams.get('state')}`, {
      headers: { cookie: preso },
    })
  }

  test('owner of another workspace with their own provider does not get into the account of someone who already exists', async () => {
    wsMal = (
      await mal('POST', '/api/account/signup', { nome: 'Mal', email: 'mal@fora.dev', senha: '12345678' })
    ).dados.workspaces[0].id
    expect((await ligaSsoDoMal('acme.com')).status).toBe(200)
    // acme.com já foi provado pelo workspace da Rita: o Mal não prova
    const lista = (await mal('GET', `/api/w/${wsMal}/sso/domains`)).dados as Json[]
    dns.set(lista[0].registro, [[lista[0].valor]])
    expect((await mal('POST', `/api/w/${wsMal}/sso/domains/verify`, { dominio: 'acme.com' })).status).toBe(
      409,
    )
    const v = await loginNoMal('rita@acme.com')
    expect(decodeURIComponent(v.headers.get('location') ?? '')).toContain('has not been proven')
    expect(v.headers.get('set-cookie') ?? '').not.toContain('broto_sessao=')
  })

  test('even with the domain proven, an account that already existed is not taken', async () => {
    // Lia tem conta com senha; o Mal controla o DNS de lia.dev e prova o domínio
    const lia = navegador()
    await lia('POST', '/api/account/signup', { nome: 'Lia', email: 'lia@lia.dev', senha: '12345678' })
    expect((await ligaSsoDoMal('lia.dev')).status).toBe(200)
    expect((await prova(mal, wsMal, 'lia.dev')).dados.provado).toBe(true)
    const v = await loginNoMal('lia@lia.dev')
    expect(decodeURIComponent(v.headers.get('location') ?? '')).toContain(
      'Sign in with your password and turn on SSO',
    )
    expect(v.headers.get('set-cookie') ?? '').not.toContain('broto_sessao=')
    // conta nova do domínio provado é criada e é do SSO do Mal
    const nova = await loginNoMal('novo@lia.dev')
    expect(nova.headers.get('location')).toContain(`/w/${wsMal}`)
  })

  test('the person themselves, logged in, links SSO and then signs in through it', async () => {
    // Rita (dona, com senha) ainda não ligou: o SSO do próprio workspace não entra na conta dela
    const a = await comeca()
    proximo = { sub: 'u-rita', email: 'rita@acme.com', email_verified: true, nonce: a.nonce }
    const recusa = await volta(a.state, a.preso)
    expect(decodeURIComponent(recusa.headers.get('location') ?? '')).toContain('turn on SSO')

    // sem sessão não liga
    const semSessao = await app.app.request(`/api/sso/${ws}/link`, { method: 'POST' })
    expect(semSessao.status).toBe(401)
    // ligar por GET (link ou navegação de outro site) não existe mais: vira login comum e é recusado
    const porGet = await eu('GET', `/api/sso/${ws}/start?ligar=1`)
    const idaGet = new URL(porGet.onde)
    desafio = idaGet.searchParams.get('code_challenge') ?? ''
    proximo = {
      sub: 'u-rita',
      email: 'rita@acme.com',
      email_verified: true,
      nonce: idaGet.searchParams.get('nonce'),
    }
    const naoLigou = await eu(
      'GET',
      `/api/sso/${ws}/callback?code=abc&state=${idaGet.searchParams.get('state')}`,
    )
    expect(naoLigou.onde).toContain('ligue o SSO')
    // POST vindo de outro site é recusado mesmo com a sessão
    const deFora = await app.app.request(`/api/sso/${ws}/link`, {
      method: 'POST',
      headers: { cookie: eu.cookie(), 'sec-fetch-site': 'cross-site' },
    })
    expect(deFora.status).toBe(403)

    // com a sessão da Rita (aberta no cadastro), mas o provedor confirma outra pessoa: não liga
    const outra = await eu('POST', `/api/sso/${ws}/link`)
    expect(outra.status).toBe(200)
    const ida1 = new URL(outra.dados.url)
    desafio = ida1.searchParams.get('code_challenge') ?? ''
    proximo = {
      sub: 'u-ze',
      email: 'ze@acme.com',
      email_verified: true,
      nonce: ida1.searchParams.get('nonce'),
    }
    const errada = await eu('GET', `/api/sso/${ws}/callback?code=abc&state=${ida1.searchParams.get('state')}`)
    expect(errada.onde).toContain('mas a sua conta é rita@acme.com')

    const liga = await eu('POST', `/api/sso/${ws}/link`)
    const ida = new URL(liga.dados.url)
    desafio = ida.searchParams.get('code_challenge') ?? ''
    proximo = {
      sub: 'u-rita',
      email: 'rita@acme.com',
      email_verified: true,
      nonce: ida.searchParams.get('nonce'),
    }
    const ligou = await eu('GET', `/api/sso/${ws}/callback?code=abc&state=${ida.searchParams.get('state')}`)
    expect(ligou.onde).toBe(
      `http://localhost:3000/w/${ws}?sso=ligado`.replace('http://localhost:3000', cfg.PUBLIC_URL),
    )

    // agora o SSO entra na conta da Rita
    const b = await comeca()
    proximo = { sub: 'u-rita', email: 'rita@acme.com', email_verified: true, nonce: b.nonce }
    const entrou = await volta(b.state, b.preso)
    expect(entrou.headers.get('location')).toContain(`/w/${ws}`)
    const cookie = (entrou.headers.get('set-cookie') ?? '').match(/broto_sessao=[^;]+/)?.[0] ?? ''
    const painel = await app.app.request(`/api/w/${ws}`, { headers: { cookie } })
    expect(((await painel.json()) as Json).cargo).toBe('owner')
    // a ligação é deste workspace: o SSO do Mal com o mesmo sujeito não serve
    const v = await loginNoMal('rita@acme.com', 'u-rita')
    expect(v.headers.get('set-cookie') ?? '').not.toContain('broto_sessao=')
  })

  test('workspace that did not prove the account domain does not link SSO to it, even with them as a member', async () => {
    // Rita (acme.com) entra no workspace do Mal, que controla o provedor e afirma o e-mail dela
    const rita = banco.pessoaPorEmail('rita@acme.com')
    banco.adicionaMembro(wsMal, rita?.id ?? '', 'member')
    const r = await eu('POST', `/api/sso/${wsMal}/link`)
    expect(r.status).toBe(403)
    expect(r.dados.erro).toContain('Só o workspace que provou o domínio')
    // o próprio Mal (fora.dev, não provado) também não liga
    expect((await mal('POST', `/api/sso/${wsMal}/link`)).status).toBe(403)
  })

  test('return without the cookie of the browser that started does not get in nor spend the state (login CSRF)', async () => {
    const a = await comeca()
    proximo = { sub: 'u-rita', email: 'rita@acme.com', email_verified: true, nonce: a.nonce }
    // o link de volta mandado a outra pessoa: sem cookie, ou com o cookie de outro login
    const semCookie = await volta(a.state, '')
    expect(decodeURIComponent(semCookie.headers.get('location') ?? '')).toContain('The sign-in expired')
    const outro = await comeca()
    const trocado = await volta(a.state, outro.preso)
    expect(decodeURIComponent(trocado.headers.get('location') ?? '')).toContain('The sign-in expired')
    // quem começou ainda termina
    desafio = new URL(a.ida).searchParams.get('code_challenge') ?? ''
    const certo = await volta(a.state, a.preso)
    expect(certo.headers.get('location')).toContain(`/w/${ws}`)
  })

  test('loose domain drops the link; proven again, it is valid again', async () => {
    const sso = (await eu('GET', `/api/w/${ws}`)).dados.workspace.ajustes.sso
    const entraRita = async () => {
      const a = await comeca()
      proximo = { sub: 'u-rita', email: 'rita@acme.com', email_verified: true, nonce: a.nonce }
      return volta(a.state, a.preso)
    }
    expect(
      (await eu('PATCH', `/api/w/${ws}`, { ajustes: { sso: { ...sso, dominios: ['outro.com'] } } })).status,
    ).toBe(200)
    const caiu = await entraRita()
    expect(decodeURIComponent(caiu.headers.get('location') ?? '')).toContain(
      'no longer belongs to this workspace',
    )
    expect(caiu.headers.get('set-cookie') ?? '').not.toContain('broto_sessao=')
    // o Zé, criado por este SSO (dona), também não entra
    const a = await comeca()
    proximo = { sub: 'u-ze', email: 'ze@acme.com', email_verified: true, nonce: a.nonce }
    expect((await volta(a.state, a.preso)).headers.get('set-cookie') ?? '').not.toContain('broto_sessao=')

    await eu('PATCH', `/api/w/${ws}`, { ajustes: { sso } })
    expect((await prova(eu, ws, 'acme.com')).dados.provado).toBe(true)
    expect((await entraRita()).headers.get('location')).toContain(`/w/${ws}`)
  })
})

describe('SSO: adjustments from the #689 review (#712)', () => {
  test('two logins in parallel tabs do not cancel each other', async () => {
    const a = await comeca()
    const b = await comeca(a.preso)
    expect(a.preso.split('=')[0]).not.toBe(b.preso.split('=')[0])
    proximo = { sub: 'u-rita', email: 'rita@acme.com', email_verified: true, nonce: a.nonce }
    const cookies = `${a.preso}; ${b.preso}`
    // o provedor de mentira confere o PKCE do último começo: aponta para o de cada aba
    desafio = a.ida.searchParams.get('code_challenge') ?? ''
    expect((await volta(a.state, cookies)).headers.get('location')).toContain(`/w/${ws}`)
    proximo = { sub: 'u-rita', email: 'rita@acme.com', email_verified: true, nonce: b.nonce }
    desafio = b.ida.searchParams.get('code_challenge') ?? ''
    expect((await volta(b.state, cookies)).headers.get('location')).toContain(`/w/${ws}`)
    // o cookie de uma aba não serve ao state da outra
    const c = await comeca()
    const d = await comeca()
    expect((await volta(c.state, d.preso)).headers.get('location')).toContain('/entrar?erro=')
  })

  test('the TXT record that vanished frees the domain on the second check; network error does not free it', async () => {
    const lista = (await eu('GET', `/api/w/${ws}/sso/domains`)).dados as Json[]
    const x = lista.find((y) => y.dominio === 'acme.com')
    const estado = async () =>
      ((await eu('GET', `/api/w/${ws}/sso/domains`)).dados as Json[]).find((y) => y.dominio === 'acme.com')
        .provado
    await app.reverificaDominiosSso()
    expect(await estado()).toBe(true)
    dns.delete(x.registro)
    await app.reverificaDominiosSso() // 1ª falta: ainda vale
    expect(await estado()).toBe(true)
    dns.set(x.registro, [[x.valor]])
    await app.reverificaDominiosSso() // voltou: zera a conta
    dns.delete(x.registro)
    await app.reverificaDominiosSso()
    expect(await estado()).toBe(true)
    await app.reverificaDominiosSso() // 2ª falta seguida: solta
    expect(await estado()).toBe(false)
    expect(banco.donoDoDominioSso('acme.com')).toBeNull()
    // dá para provar de novo
    expect((await prova(eu, ws, 'acme.com')).dados.provado).toBe(true)
  })

  test('two workspaces proving the same domain at once: one proves, the other gets 409', async () => {
    const dominio = 'ao-mesmo-tempo.dev'
    const liga = async (nome: string) => {
      const quem = navegador()
      const w = (
        await quem('POST', '/api/account/signup', {
          nome,
          email: `${nome}@fora-${nome}.dev`,
          senha: '12345678',
        })
      ).dados.workspaces[0].id as string
      const sso = (await quem('GET', `/api/w/${w}`)).dados.workspace.ajustes.sso
      await quem('PATCH', `/api/w/${w}`, { ajustes: { sso: { ...sso, dominios: [dominio] } } })
      const [x] = (await quem('GET', `/api/w/${w}/sso/domains`)).dados as Json[]
      return { quem, w, registro: x.registro as string, valor: x.valor as string }
    }
    const a = await liga('ana')
    const b = await liga('bia')
    expect(a.registro).toBe(b.registro)
    dns.set(a.registro, [[a.valor], [b.valor]])
    const [ra, rb] = await Promise.all([
      a.quem('POST', `/api/w/${a.w}/sso/domains/verify`, { dominio }),
      b.quem('POST', `/api/w/${b.w}/sso/domains/verify`, { dominio }),
    ])
    expect([ra.status, rb.status].sort()).toEqual([200, 409])
    const venceu = ra.status === 200 ? a.w : b.w
    expect(banco.donoDoDominioSso(dominio)).toBe(venceu)
    // quem perdeu continua sem a prova, mesmo tentando de novo
    const perdeu = ra.status === 200 ? b : a
    expect((await perdeu.quem('POST', `/api/w/${perdeu.w}/sso/domains/verify`, { dominio })).status).toBe(409)
    expect(banco.donoDoDominioSso(dominio)).toBe(venceu)
  })
})
