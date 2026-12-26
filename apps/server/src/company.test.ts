import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { execFileSync } from 'node:child_process'
import { readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { inflateRawSync } from 'node:zlib'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { SignedXml } from 'xml-crypto'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-empresa-')
const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', PUBLIC_URL: 'http://broto.test' })
let app: ReturnType<typeof createApp>
const database = new Db()

const dns = new Map<string, string[][]>()

beforeAll(async () => {
  app = createApp({
    config: cfg,
    db: database,
    cifra: await createCipher('z'.repeat(32)),
    txt: async (name) => dns.get(name) ?? [],
  })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

const browser = () => {
  let cookie = ''
  return async (method: string, path: string, body?: unknown): Promise<{ status: number; dados: Json }> => {
    const r = await app.app.request(path, {
      method: method,
      headers: { 'content-type': 'application/json', cookie },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const sc = r.headers.get('set-cookie')
    if (sc) cookie = sc.split(';')[0] ?? ''
    const type = r.headers.get('content-type') ?? ''
    return { status: r.status, dados: type.includes('json') ? await r.json() : await r.text() }
  }
}

const owner = browser()
const caio = browser()
let ws = ''
let caioId = ''
let sales = ''

describe('view scope', () => {
  test('restricted member does not see agents, tasks, notes or audit of another department', async () => {
    ws = (
      await owner('POST', '/api/account/signup', { nome: 'Rita', email: 'rita@acme.com', senha: '12345678' })
    ).dados.workspaces[0].id
    const cv = await owner('POST', `/api/w/${ws}/invites`, { email: 'caio@acme.com' })
    caioId = (
      await caio('POST', '/api/account/signup', {
        nome: 'Caio',
        email: 'caio@acme.com',
        senha: '12345678',
        convite: cv.dados.link.split('/invite/')[1],
      })
    ).dados.pessoa.id
    sales = (await owner('POST', `/api/w/${ws}/departments`, { nome: 'Vendas' })).dados.id
    const financas = (await owner('POST', `/api/w/${ws}/departments`, { nome: 'Finance' })).dados.id
    const max = (await owner('POST', `/api/w/${ws}/agents`, { nome: 'Max', setorId: sales })).dados.agente
    const rui = (await owner('POST', `/api/w/${ws}/agents`, { nome: 'Rui', setorId: financas })).dados.agente
    // o principal (Seiva) fica de fora dos setores; quem é restrito vê ele sempre
    await owner('PATCH', `/api/w/${ws}/agents/${max.id}`, { setorId: sales })
    await owner('PATCH', `/api/w/${ws}/agents/${rui.id}`, { setorId: financas })
    await owner('PATCH', `/api/w/${ws}/members/${caioId}`, { setores: [sales], escopo: 'setores' })
    await owner('POST', `/api/w/${ws}/tasks`, { titulo: 'Proposta', agenteId: max.id })
    await owner('POST', `/api/w/${ws}/tasks`, { titulo: 'Fechamento', agenteId: rui.id })
    await owner('POST', `/api/w/${ws}/wiki`, { titulo: 'Minimum margin', conteudo: 'x', setorId: financas })
    database.register({
      workspaceId: ws,
      tipo: 'agente.chamou',
      atorTipo: 'agent',
      atorId: rui.id,
      resumo: 'Rui closed the month',
      dados: {},
    })

    const agents = (await caio('GET', `/api/w/${ws}/agents`)).dados.map((a: Json) => a.nome)
    expect(agents).toContain('Max')
    expect(agents).not.toContain('Rui')
    const tasks = (await caio('GET', `/api/w/${ws}/tasks`)).dados.map((t: Json) => t.titulo)
    expect(tasks).toEqual(['Proposta'])
    const wiki = (await caio('GET', `/api/w/${ws}/wiki`)).dados
    expect(wiki.some((n: Json) => n.titulo === 'Minimum margin')).toBe(false)
    // quem vê tudo continua vendo tudo
    expect((await owner('GET', `/api/w/${ws}/tasks`)).dados).toHaveLength(2)
  })

  test('approvals list respects the scope: restricted only sees those of a visible agent', async () => {
    const list = (await owner('GET', `/api/w/${ws}/agents`)).dados as Json[]
    const request = (name: string) => {
      const a = list.find((x) => x.nome === name)
      const e = database.createRun({ workspaceId: ws, agenteId: a.id, pedido: 'x' })
      database.createApproval({
        workspaceId: ws,
        execucaoId: e.id,
        agenteId: a.id,
        conversaId: null,
        ferramenta: 'run_command',
        argumentos: { comando: 'ls' },
        chamadaId: `c-${name}`,
        titulo: `Pedido de ${name}`,
        resumo: '',
        risco: 'medium',
        motivo: 'teste',
        liberavel: true,
      })
    }
    request('Max')
    request('Rui')
    const fromCaio = (await caio('GET', `/api/w/${ws}/approvals?estado=pendente`)).dados.map(
      (a: Json) => a.titulo,
    )
    expect(fromCaio).toEqual(['Pedido de Max'])
    const all = (await owner('GET', `/api/w/${ws}/approvals?estado=pendente`)).dados.map(
      (a: Json) => a.titulo,
    )
    expect(all.sort()).toEqual(['Pedido de Max', 'Pedido de Rui'])
  })

  test('audit in scope: what the person did and what involves an agent they see', async () => {
    // dá ao Caio a permissão de ver auditoria por um cargo do time
    const role = await owner('POST', `/api/w/${ws}/roles`, {
      nome: 'Auditor',
      permissoes: ['auditoria.ver'],
    })
    expect(role.status).toBe(201)
    await owner('PATCH', `/api/w/${ws}/members/${caioId}`, { cargos: [role.dados.id] })
    const a = await caio('GET', `/api/w/${ws}/audit`)
    expect(a.status).toBe(200)
    const summaries = a.dados.map((e: Json) => e.resumo)
    expect(summaries).not.toContain('Rui closed the month')
    expect((await owner('GET', `/api/w/${ws}/audit`)).dados.map((e: Json) => e.resumo)).toContain(
      'Rui closed the month',
    )
  })
})

describe('SCIM 2.0', () => {
  let token = ''
  const scim = async (method: string, path: string, body?: unknown, t = token) => {
    const r = await app.app.request(`/scim/v2/${ws}${path}`, {
      method: method,
      headers: { authorization: `Bearer ${t}`, 'content-type': 'application/scim+json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    return { status: r.status, dados: r.status === 204 ? null : ((await r.json()) as Json) }
  }

  test('without a token or with SCIM off, nothing passes', async () => {
    token = (await owner('POST', `/api/w/${ws}/scim/token`)).dados.token
    expect(token).toStartWith('scim_')
    expect((await scim('GET', '/Users')).status).toBe(401) // o SCIM ainda está desligado
    const sso = (await owner('GET', `/api/w/${ws}`)).dados.workspace.ajustes.sso
    await owner('PATCH', `/api/w/${ws}`, { ajustes: { sso: { ...sso, scim: true, dominios: ['acme.com'] } } })
    expect((await scim('GET', '/Users', undefined, 'scim_errado')).status).toBe(401)
    expect((await scim('GET', '/Users')).status).toBe(200)
  })

  test('creates, finds by email, puts in the group and deactivates (leaves the team right away)', async () => {
    const fresh = await scim('POST', '/Users', {
      schemas: ['urn:ietf:params:scim:schemas:core:2.0:User'],
      userName: 'ze@acme.com',
      name: { givenName: 'Zé', familyName: 'Souza' },
      emails: [{ value: 'ze@acme.com', primary: true }],
      active: true,
    })
    expect(fresh.status).toBe(201)
    expect(fresh.dados.active).toBe(true)
    const id = fresh.dados.id
    expect((await scim('POST', '/Users', { userName: 'ze@acme.com' })).status).toBe(409)
    const finding = await scim('GET', `/Users?filter=${encodeURIComponent('userName eq "ze@acme.com"')}`)
    expect(finding.dados.totalResults).toBe(1)

    const groups = await scim('GET', `/Groups?filter=${encodeURIComponent('displayName eq "Vendas"')}`)
    expect(groups.dados.Resources[0].id).toBe(sales)
    await scim('PATCH', `/Groups/${sales}`, {
      schemas: ['urn:ietf:params:scim:api:messages:2.0:PatchOp'],
      Operations: [{ op: 'add', path: 'members', value: [{ value: id }] }],
    })
    const members = (await owner('GET', `/api/w/${ws}`)).dados.membros
    expect(members.find((m: Json) => m.id === id)?.setores).toEqual([sales])

    // Entra ID manda assim: path active, valor como texto
    const outside = await scim('PATCH', `/Users/${id}`, {
      schemas: ['urn:ietf:params:scim:api:messages:2.0:PatchOp'],
      Operations: [{ op: 'Replace', path: 'active', value: 'False' }],
    })
    expect(outside.dados.active).toBe(false)
    expect((await owner('GET', `/api/w/${ws}`)).dados.membros.some((m: Json) => m.id === id)).toBe(false)
    // quem saiu ainda é achado por e-mail, para o provedor reativar sem duplicar
    const rollback = await scim('PATCH', `/Users/${id}`, {
      schemas: ['urn:ietf:params:scim:api:messages:2.0:PatchOp'],
      Operations: [{ op: 'replace', value: { active: true } }],
    })
    expect(rollback.dados.active).toBe(true)
    expect((await scim('DELETE', `/Users/${id}`)).status).toBe(204)
    const aud = (await owner('GET', `/api/w/${ws}/audit`)).dados.map((e: Json) => e.resumo)
    expect(aud.some((r: string) => r.includes('foi desativado pelo provedor'))).toBe(true)
  })

  test('owner is not deactivated by SCIM', async () => {
    const rita = (await scim('GET', `/Users?filter=${encodeURIComponent('userName eq "rita@acme.com"')}`))
      .dados.Resources[0]
    const r = await scim('DELETE', `/Users/${rita.id}`)
    expect(r.status).toBe(409)
  })

  test('revoking the token cuts the access', async () => {
    await owner('DELETE', `/api/w/${ws}/scim/token`)
    expect((await scim('GET', '/Users')).status).toBe(401)
  })
})

describe('SSO by SAML 2.0', () => {
  const keys = temporaryFolder('broto-saml-')
  execFileSync('openssl', [
    'req',
    '-x509',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-keyout',
    join(keys, 'k.pem'),
    '-out',
    join(keys, 'c.pem'),
    '-days',
    '2',
    '-subj',
    '/CN=idp.acme.test',
  ])
  const key = readFileSync(join(keys, 'k.pem'), 'utf8')
  const cert = readFileSync(join(keys, 'c.pem'), 'utf8')
  rmSync(keys, { recursive: true, force: true })

  const response = (requestId: string, email: string, sign = true) => {
    const now = new Date()
    const after = new Date(now.getTime() + 5 * 60_000).toISOString()
    const sp = `http://broto.test/api/sso/${ws}/saml/metadata`
    const acs = `http://broto.test/api/sso/${ws}/saml/acs`
    const xml = `<samlp:Response xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion" ID="_r1" Version="2.0" IssueInstant="${now.toISOString()}" Destination="${acs}" InResponseTo="${requestId}"><saml:Issuer>https://idp.acme.test</saml:Issuer><samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Success"/></samlp:Status><saml:Assertion ID="_a1" Version="2.0" IssueInstant="${now.toISOString()}"><saml:Issuer>https://idp.acme.test</saml:Issuer><saml:Subject><saml:NameID Format="urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress">${email}</saml:NameID><saml:SubjectConfirmation Method="urn:oasis:names:tc:SAML:2.0:cm:bearer"><saml:SubjectConfirmationData InResponseTo="${requestId}" NotOnOrAfter="${after}" Recipient="${acs}"/></saml:SubjectConfirmation></saml:Subject><saml:Conditions NotBefore="${new Date(now.getTime() - 60_000).toISOString()}" NotOnOrAfter="${after}"><saml:AudienceRestriction><saml:Audience>${sp}</saml:Audience></saml:AudienceRestriction></saml:Conditions><saml:AuthnStatement AuthnInstant="${now.toISOString()}"><saml:AuthnContext><saml:AuthnContextClassRef>urn:oasis:names:tc:SAML:2.0:ac:classes:Password</saml:AuthnContextClassRef></saml:AuthnContext></saml:AuthnStatement><saml:AttributeStatement><saml:Attribute Name="displayName"><saml:AttributeValue>Bia Lima</saml:AttributeValue></saml:Attribute><saml:Attribute Name="groups"><saml:AttributeValue>vendas</saml:AttributeValue></saml:Attribute></saml:AttributeStatement></saml:Assertion></samlp:Response>`
    if (!sign) return Buffer.from(xml).toString('base64')
    const sig = new SignedXml({
      privateKey: key,
      publicCert: cert,
      signatureAlgorithm: 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256',
      canonicalizationAlgorithm: 'http://www.w3.org/2001/10/xml-exc-c14n#',
    })
    sig.addReference({
      xpath: "//*[local-name(.)='Assertion']",
      digestAlgorithm: 'http://www.w3.org/2001/04/xmlenc#sha256',
      transforms: [
        'http://www.w3.org/2000/09/xmldsig#enveloped-signature',
        'http://www.w3.org/2001/10/xml-exc-c14n#',
      ],
    })
    sig.computeSignature(xml, {
      location: { reference: "//*[local-name(.)='Assertion']/*[local-name(.)='Issuer']", action: 'after' },
    })
    return Buffer.from(sig.getSignedXml()).toString('base64')
  }

  const start = async () => {
    // o começo é um só; com protocolo SAML ele manda para o início SAML
    const r0 = await app.app.request(`/api/sso/${ws}/start`)
    const samlStart = new URL(r0.headers.get('location') ?? '')
    expect(samlStart.pathname).toBe(`/api/sso/${ws}/saml/start`)
    const r = await app.app.request(samlStart.pathname)
    const ida = new URL(r.headers.get('location') ?? '')
    const request = inflateRawSync(
      Buffer.from(ida.searchParams.get('SAMLRequest') ?? '', 'base64'),
    ).toString()
    return {
      ida,
      id: request.match(/ID="([^"]+)"/)?.[1] ?? '',
      relay: ida.searchParams.get('RelayState') ?? '',
      cookie: (r.headers.get('set-cookie') ?? '').split(';')[0] ?? '',
    }
  }
  /** O POST do provedor; sem `a`, é uma resposta empurrada para um navegador que não começou. */
  const post = (body: string, a?: { relay: string; cookie: string }) =>
    app.app.request(`/api/sso/${ws}/saml/acs`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', ...(a ? { cookie: a.cookie } : {}) },
      body: new URLSearchParams({ SAMLResponse: body, RelayState: a?.relay ?? ws }).toString(),
    })

  test('broto metadata to configure at the provider', async () => {
    const r = await app.app.request(`/api/sso/${ws}/saml/metadata`)
    const xml = await r.text()
    expect(xml).toContain(`entityID="http://broto.test/api/sso/${ws}/saml/metadata"`)
    expect(xml).toContain(`/api/sso/${ws}/saml/acs`)
  })

  test('signed response gets in, becomes a member and lands in the group department', async () => {
    const sso = (await owner('GET', `/api/w/${ws}`)).dados.workspace.ajustes.sso
    const aj = await owner('PATCH', `/api/w/${ws}`, {
      ajustes: {
        sso: {
          ...sso,
          ativo: true,
          protocolo: 'saml',
          dominios: ['acme.com'],
          provisionar: true,
          grupos: [{ grupo: 'vendas', cargoTimeId: null, setorId: sales }],
          saml: { entrada: 'https://idp.acme.test/sso', emissor: 'https://idp.acme.test', certificado: cert },
        },
      },
    })
    expect(aj.status).toBe(200)
    // prova acme.com por DNS (#688)
    const dom = ((await owner('GET', `/api/w/${ws}/sso/domains`)).dados as Json[])[0]
    dns.set(dom.registro, [[dom.valor]])
    expect(
      (await owner('POST', `/api/w/${ws}/sso/domains/verify`, { dominio: 'acme.com' })).dados.provado,
    ).toBe(true)
    const started = await start()
    const { ida, id } = started
    expect(ida.origin).toBe('https://idp.acme.test')
    expect(id).not.toBe('')
    const v = await post(response(id, 'bia@acme.com'), started)
    expect(v.headers.get('location')).toBe(`http://broto.test/w/${ws}`)
    const members = (await owner('GET', `/api/w/${ws}`)).dados.membros
    const bia = members.find((m: Json) => m.email === 'bia@acme.com')
    expect(bia?.nome).toBe('Bia Lima')
    expect(bia?.setores).toEqual([sales])
  })

  test('account that already existed (with password) is not taken by SAML unless the person links it (#688)', async () => {
    const a = await start()
    const r = await post(response(a.id, 'caio@acme.com'), a)
    expect(shown(r)).toContain('Sign in with your password and turn on SSO')
    expect(r.headers.get('set-cookie') ?? '').not.toContain('broto_sessao=')
    // a Bia, criada por este SSO, entra de novo
    const b = await start()
    const bia = await post(response(b.id, 'bia@acme.com'), b)
    expect(bia.headers.get('location')).toBe(`http://broto.test/w/${ws}`)
  })

  test('Caio, logged in, links SAML to the account and then signs in through it (#688)', async () => {
    const caioCookie = await (async () => {
      const r = await app.app.request('/api/account/sign-in', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'caio@acme.com', senha: '12345678' }),
      })
      return r.headers.get('set-cookie')
    })()
    // acme.com exige SSO? aqui não: então a senha ainda vale e abre a sessão
    const cookie = (caioCookie ?? '').match(/broto_sessao=[^;]+/)?.[0] ?? ''
    expect(cookie).not.toBe('')
    const r = await app.app.request(`/api/sso/${ws}/link`, {
      method: 'POST',
      headers: { cookie, 'sec-fetch-site': 'same-origin' },
    })
    expect(r.status).toBe(200)
    const ida = new URL(((await r.json()) as { url: string }).url)
    const relay = ida.searchParams.get('RelayState') ?? ''
    expect(relay).toStartWith('ligar:')
    const request = inflateRawSync(
      Buffer.from(ida.searchParams.get('SAMLRequest') ?? '', 'base64'),
    ).toString()
    const id = request.match(/ID="([^"]+)"/)?.[1] ?? ''
    const enabled = await app.app.request(`/api/sso/${ws}/saml/acs`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        cookie: (r.headers.get('set-cookie') ?? '').split(';')[0] ?? '',
      },
      body: new URLSearchParams({
        SAMLResponse: response(id, 'caio@acme.com'),
        RelayState: relay,
      }).toString(),
    })
    expect(enabled.headers.get('location')).toBe(`http://broto.test/w/${ws}/settings/account?login=connected`)
    const a = await start()
    const v = await post(response(a.id, 'caio@acme.com'), a)
    expect(v.headers.get('location')).toBe(`http://broto.test/w/${ws}`)
    expect(v.headers.get('set-cookie') ?? '').toContain('broto_sessao=')
  })

  const shown = (r: Response) =>
    decodeURIComponent((r.headers.get('set-cookie') ?? '').match(/broto_link_error=([^;]*)/)?.[1] ?? '')

  const refusal = (requestId: string) =>
    Buffer.from(
      `<samlp:Response xmlns:samlp="urn:oasis:names:tc:SAML:2.0:protocol" xmlns:saml="urn:oasis:names:tc:SAML:2.0:assertion" ID="_r2" Version="2.0" IssueInstant="${new Date().toISOString()}" InResponseTo="${requestId}"><saml:Issuer>https://idp.acme.test</saml:Issuer><samlp:Status><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:Responder"><samlp:StatusCode Value="urn:oasis:names:tc:SAML:2.0:status:AuthnFailed"/></samlp:StatusCode><samlp:StatusMessage>Provider detail 4821</samlp:StatusMessage></samlp:Status></samlp:Response>`,
    ).toString('base64')

  test('a refusal from the provider shows our own message', async () => {
    const a = await start()
    const v = await post(refusal(a.id), a)
    expect(v.headers.get('location')).toBe('http://broto.test/sign-in?erro=failed')
    expect(shown(v)).toBe('Could not sign in: the provider’s answer was not accepted.')
  })

  test('a refused connection comes back to the account page', async () => {
    const v = await post(refusal('_unknown'), { relay: 'ligar:abc', cookie: '' })
    expect(v.headers.get('location')).toBe(`http://broto.test/w/${ws}/settings/account?login=failed`)
    expect(shown(v)).not.toContain('4821')
  })

  test('without a signature, from another domain or repeated, does not get in', async () => {
    const a = await start()
    const withoutSignature = await post(response(a.id, 'leo@acme.com', false), a)
    expect(withoutSignature.headers.get('location')).toBe('http://broto.test/sign-in?erro=failed')
    const b = await start()
    const outside = await post(response(b.id, 'leo@outra.com'), b)
    expect(shown(outside)).toContain('is not from a domain')
    // um pedido que o broto não fez (ou que já foi usado) não serve
    const c = await start()
    const repetida = await post(response('_pedido_inventado', 'leo@acme.com'), c)
    expect(repetida.headers.get('location')).toBe('http://broto.test/sign-in?erro=failed')
  })

  test('valid response pushed to another browser does not get in (login CSRF, #708)', async () => {
    // o atacante começa o login no navegador dele e guarda a resposta do provedor
    const atacante = await start()
    const reply = response(atacante.id, 'bia@acme.com')
    // a vítima recebe o POST sem o cookie do atacante: sem cookie, cookie de outro login ou relay forjado
    const withoutCookie = await post(reply, { relay: atacante.relay, cookie: '' })
    expect(shown(withoutCookie)).toContain('did not start in this browser')
    expect(withoutCookie.headers.get('set-cookie') ?? '').not.toContain('broto_sessao=')
    const other = await start()
    const swapped = await post(reply, { relay: atacante.relay, cookie: other.cookie })
    expect(swapped.headers.get('set-cookie') ?? '').not.toContain('broto_sessao=')
    const forjado = await post(reply, { relay: ws, cookie: atacante.cookie })
    expect(forjado.headers.get('set-cookie') ?? '').not.toContain('broto_sessao=')
    // duas abas: o login da outra continua valendo
    const ok = await post(response(other.id, 'bia@acme.com'), other)
    expect(ok.headers.get('location')).toBe(`http://broto.test/w/${ws}`)
  })

  test('a removed member does not come back through SAML', async () => {
    const bia = database.personByEmail('bia@acme.com')?.id ?? ''
    expect((await owner('DELETE', `/api/w/${ws}/members/${bia}`)).status).toBe(200)
    const a = await start()
    const v = await post(response(a.id, 'bia@acme.com'), a)
    expect(shown(v)).toContain('no longer on this team')
    expect(v.headers.get('set-cookie') ?? '').not.toContain('broto_sessao=')
    expect(database.role(ws, bia)).toBeNull()
  })
})
