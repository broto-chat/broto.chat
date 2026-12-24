/** Web Push (#478): vetor do RFC 8291, chaves VAPID, endereços aceitos e rotas. Sem rede. */

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { createECDH, createPublicKey, createVerify } from 'node:crypto'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'
import { autorizacaoVapid, bodyCipher, sendPush, validEndpoint, vapidKeys } from './webpush'

setDefaultTimeout(30_000)
const b = (s: string) => Buffer.from(s, 'base64url')

// RFC 8291, apêndice A
const UA = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
  p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
  auth: 'BTBZMqHH6r4Tts7J_aSIgg',
}

describe('cipher and signature', () => {
  test('the encrypted body matches the RFC 8291 vector', () => {
    const r = bodyCipher(UA, Buffer.from('When I grow up, I want to be a watermelon'), {
      privada: b('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'),
      sal: b('DGv6ra1nlYgDCS1FRnbzlw'),
    })
    expect(r.toString('base64url')).toBe(
      'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
    )
  })
  test('subscription with a bad key is refused', () => {
    expect(() => bodyCipher({ ...UA, auth: 'curto' }, Buffer.from('x'))).toThrow()
    expect(() => bodyCipher({ ...UA, p256dh: 'curto' }, Buffer.from('x'))).toThrow()
  })
  test('the VAPID is an ES256 JWT that the public key verifies', () => {
    const e = createECDH('prime256v1')
    e.generateKeys()
    const k = {
      publica: e.getPublicKey().toString('base64url'),
      privada: e.getPrivateKey().toString('base64url'),
    }
    const h = autorizacaoVapid('https://fcm.googleapis.com/fcm/send/abc', k, 'https://broto.chat', 1_000_000)
    const jwt = /t=([\w-]+\.[\w-]+\.[\w-]+)/.exec(h)?.[1] ?? ''
    const [cab, body, ass] = jwt.split('.') as [string, string, string]
    expect(JSON.parse(b(body).toString())).toMatchObject({
      aud: 'https://fcm.googleapis.com',
      sub: 'https://broto.chat',
    })
    const pub = e.getPublicKey()
    const key = createPublicKey({
      key: {
        kty: 'EC',
        crv: 'P-256',
        x: pub.subarray(1, 33).toString('base64url'),
        y: pub.subarray(33).toString('base64url'),
      },
      format: 'jwk',
    })
    expect(
      createVerify('SHA256').update(`${cab}.${body}`).verify({ key: key, dsaEncoding: 'ieee-p1363' }, b(ass)),
    ).toBe(true)
    expect(h).toContain(`k=${k.publica}`)
  })
  test('only browser push services, over https and without a port', () => {
    expect(validEndpoint('https://fcm.googleapis.com/fcm/send/x')).toBe(true)
    expect(validEndpoint('https://updates.push.services.mozilla.com/wpush/v2/x')).toBe(true)
    expect(validEndpoint('https://web.push.apple.com/x')).toBe(true)
    for (const bad of [
      'http://fcm.googleapis.com/x',
      'https://127.0.0.1/x',
      'https://localhost/x',
      'https://169.254.169.254/latest',
      'https://fcm.googleapis.com.evil.com/x',
      'https://evil.com/?fcm.googleapis.com',
      'https://fcm.googleapis.com:8443/x',
      'https://u:p@fcm.googleapis.com/x',
      'nao-e-url',
    ])
      expect(validEndpoint(bad)).toBe(false)
  })
})

describe('chaves VAPID', () => {
  test('stay encrypted in the database; with another master secret a new pair is born, without error', async () => {
    const db = new Db()
    const old = await createCipher('a'.repeat(32))
    const first = await vapidKeys(db, old)
    expect(await vapidKeys(db, old)).toEqual(first)
    expect(JSON.stringify(db.serverState('vapid')?.valor)).not.toContain(first.privada)
    const second = await vapidKeys(db, await createCipher('b'.repeat(32)))
    expect(second.publica).not.toBe(first.publica)
  })
})

describe('sending', () => {
  const k = (() => {
    const e = createECDH('prime256v1')
    e.generateKeys()
    return {
      publica: e.getPublicKey().toString('base64url'),
      privada: e.getPrivateKey().toString('base64url'),
    }
  })()
  const notice = { titulo: 't', texto: 'x', url: '/w/1' }
  test('sends encrypted, with VAPID and without following redirects; 410 and 404 expire', async () => {
    let seen: RequestInit | undefined
    const ok = async (_: string, i: RequestInit) => {
      seen = i
      return new Response(null, { status: 201 })
    }
    expect(await sendPush(UA, notice, k, 'https://broto.chat', ok)).toBe('enviado')
    expect(seen?.redirect).toBe('error')
    const cab = (seen?.headers ?? {}) as Record<string, string>
    expect(String(cab.authorization)).toStartWith('vapid t=')
    const sentBody = seen?.body as Buffer
    expect(Buffer.from(sentBody).toString()).not.toContain('"titulo"')
    for (const status of [404, 410])
      expect(
        await sendPush(UA, notice, k, 'https://broto.chat', async () => new Response(null, { status })),
      ).toBe('expirada')
    expect(
      await sendPush(UA, notice, k, 'https://broto.chat', async () => new Response(null, { status: 500 })),
    ).toBe('falhou')
    expect(
      await sendPush(UA, notice, k, 'https://broto.chat', async () => {
        throw new Error('rede')
      }),
    ).toBe('falhou')
  })
  test('address outside the list never becomes a request', async () => {
    let called = false
    const r = await sendPush(
      { ...UA, endpoint: 'https://127.0.0.1/x' },
      notice,
      k,
      'https://broto.chat',
      async () => {
        called = true
        return new Response(null, { status: 201 })
      },
    )
    expect(r).toBe('expirada')
    expect(called).toBe(false)
  })
})

const dir = temporaryFolder('broto-push-')
const database = new Db()
let created: ReturnType<typeof createApp>
let cookie = ''
let ws = ''
const requests: { url: string; init: RequestInit }[] = []
let pushStatus = 201
let cipher: Awaited<ReturnType<typeof createCipher>>
const request = async (method: string, path: string, body?: unknown, withCookie = true) => {
  const r = await created.app.request(`http://localhost${path}`, {
    method: method,
    headers: { ...(body ? { 'content-type': 'application/json' } : {}), ...(withCookie ? { cookie } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  // biome-ignore lint/suspicious/noExplicitAny: resposta de teste, conferida com expect
  return { status: r.status, dados: (await r.json().catch(() => null)) as any }
}

describe('routes', () => {
  beforeAll(async () => {
    cipher = await createCipher('s'.repeat(32))
    const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', LIMITE_TENTATIVAS: '1000' })
    created = createApp({
      config: cfg,
      db: database,
      cifra: cipher,
      buscaPush: async (url, init) => {
        requests.push({ url, init })
        return new Response(null, { status: pushStatus })
      },
    })
    const r = await created.app.request('http://localhost/api/account/signup', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nome: 'Ana', email: 'ana@push.test', senha: 'senha-bem-longa-1' }),
    })
    cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    ws = ((await r.json()) as { workspaces: { id: string }[] }).workspaces[0]?.id ?? ''
  })
  afterAll(() => {
    created.encerra()
    rmSync(dir, { recursive: true, force: true })
  })

  test('public key only for whoever got in; the private one never leaves nor stays in the clear', async () => {
    expect((await request('GET', '/api/push/key', undefined, false)).status).toBe(401)
    const r = await request('GET', '/api/push/key')
    expect(r.status).toBe(200)
    expect(b(r.dados.chave)).toHaveLength(65)
    expect(JSON.stringify(r.dados)).not.toContain('privada')
    const k = await vapidKeys(database, cipher)
    expect(k.publica).toBe(r.dados.chave)
    const saved = JSON.stringify(database.serverState('vapid')?.valor)
    expect(saved).not.toContain(k.privada)
  })

  test('subscribes, changes owner by address and removes; refuses bad address and key', async () => {
    const body = { endpoint: UA.endpoint, keys: { p256dh: UA.p256dh, auth: UA.auth } }
    expect((await request('POST', '/api/push/subscriptions', body, false)).status).toBe(401)
    expect(
      (await request('POST', '/api/push/subscriptions', { ...body, endpoint: 'https://127.0.0.1/x' })).status,
    ).toBe(400)
    expect(
      (await request('POST', '/api/push/subscriptions', { ...body, endpoint: 'http://fcm.googleapis.com/x' }))
        .status,
    ).toBe(400)
    expect(
      (await request('POST', '/api/push/subscriptions', { ...body, keys: { p256dh: 'x', auth: 'y' } }))
        .status,
    ).toBe(400)
    expect((await request('POST', '/api/push/subscriptions', body)).status).toBe(200)
    const ana = database.personByEmail('ana@push.test')
    expect(database.pushOf(ana?.id ?? '')).toHaveLength(1)
    // repetir não duplica
    await request('POST', '/api/push/subscriptions', body)
    expect(database.pushOf(ana?.id ?? '')).toHaveLength(1)
    expect((await request('DELETE', '/api/push/subscriptions', { endpoint: UA.endpoint })).status).toBe(200)
    expect(database.pushOf(ana?.id ?? '')).toHaveLength(0)
  })

  test('a delivery notice goes to the device, and a dead subscription is deleted', async () => {
    const body = { endpoint: UA.endpoint, keys: { p256dh: UA.p256dh, auth: UA.auth } }
    await request('POST', '/api/push/subscriptions', body)
    const ana = database.personByEmail('ana@push.test')
    const [agentEntry] = database.agents(ws)
    if (!agentEntry || !ana) throw new Error('sem agente')
    const ex = database.createRun({ workspaceId: ws, agenteId: agentEntry.id, pedido: 'p', titulo: 't' })
    const delivery = database.createDelivery({
      workspaceId: ws,
      agenteId: agentEntry.id,
      execucaoId: ex.id,
      titulo: 'Report',
      formato: 'pdf',
      caminho: 'x.pdf',
      tamanho: 1,
    })
    const pref = database.preferences(ws, ana.id)
    const enable = (v: boolean) =>
      database.setPreferences(ws, ana.id, {
        ...pref,
        notificacoes: { ...pref.notificacoes, tipos: { ...pref.notificacoes.tipos, entregas: v } },
      })
    enable(true)
    requests.length = 0
    created.avisa(ws, { tipo: 'entrega', entrega: delivery })
    await Bun.sleep(50)
    expect(requests).toHaveLength(1)
    expect(requests[0]?.url).toBe(UA.endpoint)
    // quem desligou o tipo de aviso não recebe
    enable(false)
    created.avisa(ws, { tipo: 'entrega', entrega: delivery })
    await Bun.sleep(50)
    expect(requests).toHaveLength(1)
    enable(true)
    // o serviço diz que a inscrição morreu (410): ela some
    pushStatus = 410
    created.avisa(ws, { tipo: 'entrega', entrega: delivery })
    await Bun.sleep(50)
    expect(requests).toHaveLength(2)
    expect(database.pushOf(ana.id)).toHaveLength(0)
  })
  test('the phone app registers the Expo token and receives the notice through it', async () => {
    const token = 'ExponentPushToken[cccccccccccccccccccccc]'
    expect((await request('POST', '/api/push/app', { token: 'https://fcm.googleapis.com/x' })).status).toBe(
      400,
    )
    expect((await request('POST', '/api/push/app', { token }, false)).status).toBe(401)
    expect((await request('POST', '/api/push/app', { token })).status).toBe(200)
    const ana = database.personByEmail('ana@push.test')
    const [agentEntry] = database.agents(ws)
    if (!agentEntry || !ana) throw new Error('sem agente')
    expect(database.pushOf(ana.id).map((i) => i.endpoint)).toContain(`expo:${token}`)
    const ex = database.createRun({ workspaceId: ws, agenteId: agentEntry.id, pedido: 'p', titulo: 't' })
    const delivery = database.createDelivery({
      workspaceId: ws,
      agenteId: agentEntry.id,
      execucaoId: ex.id,
      titulo: 'Planilha',
      formato: 'xlsx',
      caminho: 'x.xlsx',
      tamanho: 1,
    })
    requests.length = 0
    pushStatus = 200
    created.avisa(ws, { tipo: 'entrega', entrega: delivery })
    await Bun.sleep(50)
    expect(requests.map((x) => x.url)).toEqual(['https://exp.host/--/api/v2/push/send'])
    const body = JSON.parse(String(requests[0]?.init.body)) as { to: string; title: string }[]
    expect(body[0]?.to).toBe(token)
    expect(JSON.stringify(body)).not.toContain('Planilha')
    expect((await request('DELETE', '/api/push/app', { token })).status).toBe(200)
    expect(database.pushOf(ana.id)).toHaveLength(0)
  })

  test('the notice of an action that does not return only leads to the card, with nothing to approve in the notice', async () => {
    const token = 'ExponentPushToken[dddddddddddddddddddddd]'
    await request('POST', '/api/push/app', { token })
    const ana = database.personByEmail('ana@push.test')
    const [agentEntry] = database.agents(ws)
    if (!agentEntry || !ana) throw new Error('sem agente')
    const pref = database.preferences(ws, ana.id)
    database.setPreferences(ws, ana.id, {
      ...pref,
      notificacoes: { ...pref.notificacoes, tipos: { ...pref.notificacoes.tipos, aprovacoes: true } },
    })
    const ex = database.createRun({ workspaceId: ws, agenteId: agentEntry.id, pedido: 'p', titulo: 't' })
    const approval = database.createApproval({
      workspaceId: ws,
      execucaoId: ex.id,
      agenteId: agentEntry.id,
      conversaId: null,
      ferramenta: 'enviar_email',
      argumentos: {},
      titulo: 'Enviar e-mail ao cliente',
      resumo: '',
      risco: 'high',
      motivo: 'Ação que não volta',
      liberavel: false,
      irreversivel: true,
      chamadaId: 'irrev-1',
    })
    requests.length = 0
    pushStatus = 200
    created.avisa(ws, { tipo: 'aprovacao', aprovacao: approval })
    await Bun.sleep(50)
    const notice = JSON.parse(String(requests[0]?.init.body))[0] as Record<string, unknown>
    // abre o cartão na Caixa e não carrega nenhuma ação de aprovar
    expect(notice.data).toEqual({ url: `/w/${ws}/caixa` })
    expect(notice.title).toBe('broto.chat')
    expect(notice.body).toBe('Um agente pede seu ok')
    expect(JSON.stringify(notice)).not.toContain('Enviar e-mail ao cliente')
    for (const key of ['categoryId', 'actions', 'buttons', 'aprovar'])
      expect(Object.keys(notice)).not.toContain(key)
    expect(String(notice.body)).not.toContain('/api/')
    // nada foi decidido só por ter chegado o aviso
    expect(database.approval(approval.id)?.estado).toBe('pending')
    await request('DELETE', '/api/push/app', { token })
  })
  test('the native app notice sends no title, error, text or agent name to the push service', async () => {
    const token = 'ExponentPushToken[eeeeeeeeeeeeeeeeeeeeee]'
    await request('POST', '/api/push/app', { token })
    const ana = database.personByEmail('ana@push.test')
    const [agentEntry] = database.agents(ws)
    if (!agentEntry || !ana) throw new Error('sem agente')
    const pref = database.preferences(ws, ana.id)
    database.setPreferences(ws, ana.id, {
      ...pref,
      notificacoes: {
        ...pref.notificacoes,
        tipos: { ...pref.notificacoes.tipos, aprovacoes: true, falhas: true, mencoes: true },
      },
    })
    const secret = 'abc123segredo'
    const conversation = database.createConversation(ws, 'direct', agentEntry.nome, [
      { tipo: 'person', id: ana.id },
      { tipo: 'agent', id: agentEntry.id },
    ])
    const run = database.createRun({
      workspaceId: ws,
      agenteId: agentEntry.id,
      conversaId: conversation.id,
      pedido: 'p',
      titulo: 'Backup do cliente Acme',
    })
    const approval = database.createApproval({
      workspaceId: ws,
      execucaoId: run.id,
      agenteId: agentEntry.id,
      conversaId: conversation.id,
      ferramenta: 'rodar_comando',
      argumentos: {},
      titulo: `Rodar \`curl -H "Authorization: Bearer ${secret}"\``,
      resumo: '',
      risco: 'high',
      motivo: 'comando',
      liberavel: true,
      irreversivel: false,
      chamadaId: 'segredo-1',
    })
    const message = database.createMessage({
      conversaId: conversation.id,
      autorTipo: 'agent',
      autorId: agentEntry.id,
      texto: `@Ana a senha do painel é ${secret}`,
    })
    const cases = [
      {
        notice: { tipo: 'aprovacao', aprovacao: approval } as const,
        body: 'Um agente pede seu ok',
        url: `/w/${ws}/caixa`,
      },
      {
        notice: {
          tipo: 'execucao',
          execucao: { ...run, estado: 'failed', erro: `token ${secret} recusado` },
        } as const,
        body: 'Um agente não conseguiu terminar',
        url: `/w/${ws}/c/${conversation.id}`,
      },
      {
        notice: { tipo: 'mensagem', conversaId: conversation.id, mensagem: message } as const,
        body: 'Você foi mencionado',
        url: `/w/${ws}/c/${conversation.id}`,
      },
    ]
    pushStatus = 200
    for (const { notice, body, url } of cases) {
      requests.length = 0
      created.avisa(ws, notice)
      await Bun.sleep(50)
      const toApp = requests.filter((x) => x.url === 'https://exp.host/--/api/v2/push/send')
      expect(toApp).toHaveLength(1)
      const sent = String(toApp[0]?.init.body)
      for (const leak of [secret, agentEntry.nome, 'Acme', 'Rodar', 'painel'])
        expect(sent).not.toContain(leak)
      expect(JSON.parse(sent)[0]).toMatchObject({ title: 'broto.chat', body, data: { url } })
    }
    await request('DELETE', '/api/push/app', { token })
  })
  test('lists the devices without keys, stores the name, removes by code and sends a test notice', async () => {
    const body = { endpoint: UA.endpoint, keys: { p256dh: UA.p256dh, auth: UA.auth } }
    expect((await request('GET', '/api/push/subscriptions', undefined, false)).status).toBe(401)
    expect((await request('POST', '/api/push/test')).status).toBe(409)
    expect(
      (await request('POST', '/api/push/subscriptions', { ...body, nome: '  iPhone da Ana ' })).status,
    ).toBe(200)
    // inscrever de novo sem nome mantém o nome
    await request('POST', '/api/push/subscriptions', body)
    const l = await request('GET', '/api/push/subscriptions')
    expect(l.status).toBe(200)
    expect(l.dados.aparelhos).toHaveLength(1)
    expect(l.dados.aparelhos[0]).toMatchObject({ nome: 'iPhone da Ana', app: false })
    const text = JSON.stringify(l.dados)
    for (const secret of [UA.endpoint, UA.p256dh, UA.auth]) expect(text).not.toContain(secret)
    pushStatus = 201
    requests.length = 0
    const t = await request('POST', '/api/push/test')
    expect(t.status).toBe(200)
    expect(t.dados).toMatchObject({ aparelhos: 1, enviados: 1 })
    expect(requests.map((x) => x.url)).toEqual([UA.endpoint])
    const from = await request('POST', '/api/push/test')
    expect(from.status).toBe(429)
    expect(requests).toHaveLength(1)
    expect((await request('DELETE', '/api/push/subscriptions/naoexiste')).status).toBe(404)
    expect((await request('DELETE', `/api/push/subscriptions/${l.dados.aparelhos[0].id}`)).status).toBe(200)
    expect((await request('GET', '/api/push/subscriptions')).dados.aparelhos).toHaveLength(0)
  })
})
