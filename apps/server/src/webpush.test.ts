/** Web Push (#478): vetor do RFC 8291, chaves VAPID, endereços aceitos e rotas. Sem rede. */

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { createECDH, createPublicKey, createVerify } from 'node:crypto'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Banco } from '@broto/db'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { criaApp } from './app'
import { criaCifra } from './cifra'
import { autorizacaoVapid, chavesVapid, cifraCorpo, endpointValido, enviaPush } from './webpush'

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
    const r = cifraCorpo(UA, Buffer.from('When I grow up, I want to be a watermelon'), {
      privada: b('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'),
      sal: b('DGv6ra1nlYgDCS1FRnbzlw'),
    })
    expect(r.toString('base64url')).toBe(
      'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
    )
  })
  test('subscription with a bad key is refused', () => {
    expect(() => cifraCorpo({ ...UA, auth: 'curto' }, Buffer.from('x'))).toThrow()
    expect(() => cifraCorpo({ ...UA, p256dh: 'curto' }, Buffer.from('x'))).toThrow()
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
    const [cab, corpo, ass] = jwt.split('.') as [string, string, string]
    expect(JSON.parse(b(corpo).toString())).toMatchObject({
      aud: 'https://fcm.googleapis.com',
      sub: 'https://broto.chat',
    })
    const pub = e.getPublicKey()
    const chave = createPublicKey({
      key: {
        kty: 'EC',
        crv: 'P-256',
        x: pub.subarray(1, 33).toString('base64url'),
        y: pub.subarray(33).toString('base64url'),
      },
      format: 'jwk',
    })
    expect(
      createVerify('SHA256')
        .update(`${cab}.${corpo}`)
        .verify({ key: chave, dsaEncoding: 'ieee-p1363' }, b(ass)),
    ).toBe(true)
    expect(h).toContain(`k=${k.publica}`)
  })
  test('only browser push services, over https and without a port', () => {
    expect(endpointValido('https://fcm.googleapis.com/fcm/send/x')).toBe(true)
    expect(endpointValido('https://updates.push.services.mozilla.com/wpush/v2/x')).toBe(true)
    expect(endpointValido('https://web.push.apple.com/x')).toBe(true)
    for (const ruim of [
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
      expect(endpointValido(ruim)).toBe(false)
  })
})

describe('chaves VAPID', () => {
  test('stay encrypted in the database; with another master secret a new pair is born, without error', async () => {
    const db = new Banco()
    const antiga = await criaCifra('a'.repeat(32))
    const primeira = await chavesVapid(db, antiga)
    expect(await chavesVapid(db, antiga)).toEqual(primeira)
    expect(JSON.stringify(db.estadoServidor('vapid')?.valor)).not.toContain(primeira.privada)
    const segunda = await chavesVapid(db, await criaCifra('b'.repeat(32)))
    expect(segunda.publica).not.toBe(primeira.publica)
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
  const aviso = { titulo: 't', texto: 'x', url: '/w/1' }
  test('sends encrypted, with VAPID and without following redirects; 410 and 404 expire', async () => {
    let visto: RequestInit | undefined
    const ok = async (_: string, i: RequestInit) => {
      visto = i
      return new Response(null, { status: 201 })
    }
    expect(await enviaPush(UA, aviso, k, 'https://broto.chat', ok)).toBe('enviado')
    expect(visto?.redirect).toBe('error')
    const cab = (visto?.headers ?? {}) as Record<string, string>
    expect(String(cab.authorization)).toStartWith('vapid t=')
    const corpoEnviado = visto?.body as Buffer
    expect(Buffer.from(corpoEnviado).toString()).not.toContain('"titulo"')
    for (const status of [404, 410])
      expect(
        await enviaPush(UA, aviso, k, 'https://broto.chat', async () => new Response(null, { status })),
      ).toBe('expirada')
    expect(
      await enviaPush(UA, aviso, k, 'https://broto.chat', async () => new Response(null, { status: 500 })),
    ).toBe('falhou')
    expect(
      await enviaPush(UA, aviso, k, 'https://broto.chat', async () => {
        throw new Error('rede')
      }),
    ).toBe('falhou')
  })
  test('address outside the list never becomes a request', async () => {
    let chamou = false
    const r = await enviaPush(
      { ...UA, endpoint: 'https://127.0.0.1/x' },
      aviso,
      k,
      'https://broto.chat',
      async () => {
        chamou = true
        return new Response(null, { status: 201 })
      },
    )
    expect(r).toBe('expirada')
    expect(chamou).toBe(false)
  })
})

const dir = pastaTemporaria('broto-push-')
const banco = new Banco()
let criado: ReturnType<typeof criaApp>
let cookie = ''
let ws = ''
const pedidos: { url: string; init: RequestInit }[] = []
let statusDoPush = 201
let cifra: Awaited<ReturnType<typeof criaCifra>>
const pede = async (metodo: string, caminho: string, corpo?: unknown, comCookie = true) => {
  const r = await criado.app.request(`http://localhost${caminho}`, {
    method: metodo,
    headers: { ...(corpo ? { 'content-type': 'application/json' } : {}), ...(comCookie ? { cookie } : {}) },
    ...(corpo ? { body: JSON.stringify(corpo) } : {}),
  })
  // biome-ignore lint/suspicious/noExplicitAny: resposta de teste, conferida com expect
  return { status: r.status, dados: (await r.json().catch(() => null)) as any }
}

describe('routes', () => {
  beforeAll(async () => {
    cifra = await criaCifra('s'.repeat(32))
    const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1', LIMITE_TENTATIVAS: '1000' })
    criado = criaApp({
      config: cfg,
      db: banco,
      cifra,
      buscaPush: async (url, init) => {
        pedidos.push({ url, init })
        return new Response(null, { status: statusDoPush })
      },
    })
    const r = await criado.app.request('http://localhost/api/account/signup', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ nome: 'Ana', email: 'ana@push.test', senha: 'senha-bem-longa-1' }),
    })
    cookie = (r.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
    ws = ((await r.json()) as { workspaces: { id: string }[] }).workspaces[0]?.id ?? ''
  })
  afterAll(() => {
    criado.encerra()
    rmSync(dir, { recursive: true, force: true })
  })

  test('public key only for whoever got in; the private one never leaves nor stays in the clear', async () => {
    expect((await pede('GET', '/api/push/key', undefined, false)).status).toBe(401)
    const r = await pede('GET', '/api/push/key')
    expect(r.status).toBe(200)
    expect(b(r.dados.chave)).toHaveLength(65)
    expect(JSON.stringify(r.dados)).not.toContain('privada')
    const k = await chavesVapid(banco, cifra)
    expect(k.publica).toBe(r.dados.chave)
    const guardado = JSON.stringify(banco.estadoServidor('vapid')?.valor)
    expect(guardado).not.toContain(k.privada)
  })

  test('subscribes, changes owner by address and removes; refuses bad address and key', async () => {
    const corpo = { endpoint: UA.endpoint, keys: { p256dh: UA.p256dh, auth: UA.auth } }
    expect((await pede('POST', '/api/push/subscriptions', corpo, false)).status).toBe(401)
    expect(
      (await pede('POST', '/api/push/subscriptions', { ...corpo, endpoint: 'https://127.0.0.1/x' })).status,
    ).toBe(400)
    expect(
      (await pede('POST', '/api/push/subscriptions', { ...corpo, endpoint: 'http://fcm.googleapis.com/x' }))
        .status,
    ).toBe(400)
    expect(
      (await pede('POST', '/api/push/subscriptions', { ...corpo, keys: { p256dh: 'x', auth: 'y' } })).status,
    ).toBe(400)
    expect((await pede('POST', '/api/push/subscriptions', corpo)).status).toBe(200)
    const ana = banco.pessoaPorEmail('ana@push.test')
    expect(banco.pushDe(ana?.id ?? '')).toHaveLength(1)
    // repetir não duplica
    await pede('POST', '/api/push/subscriptions', corpo)
    expect(banco.pushDe(ana?.id ?? '')).toHaveLength(1)
    expect((await pede('DELETE', '/api/push/subscriptions', { endpoint: UA.endpoint })).status).toBe(200)
    expect(banco.pushDe(ana?.id ?? '')).toHaveLength(0)
  })

  test('a delivery notice goes to the device, and a dead subscription is deleted', async () => {
    const corpo = { endpoint: UA.endpoint, keys: { p256dh: UA.p256dh, auth: UA.auth } }
    await pede('POST', '/api/push/subscriptions', corpo)
    const ana = banco.pessoaPorEmail('ana@push.test')
    const [ag] = banco.agentes(ws)
    if (!ag || !ana) throw new Error('sem agente')
    const ex = banco.criaExecucao({ workspaceId: ws, agenteId: ag.id, pedido: 'p', titulo: 't' })
    const entrega = banco.criaEntrega({
      workspaceId: ws,
      agenteId: ag.id,
      execucaoId: ex.id,
      titulo: 'Report',
      formato: 'pdf',
      caminho: 'x.pdf',
      tamanho: 1,
    })
    const pref = banco.preferencias(ws, ana.id)
    const liga = (v: boolean) =>
      banco.definePreferencias(ws, ana.id, {
        ...pref,
        notificacoes: { ...pref.notificacoes, tipos: { ...pref.notificacoes.tipos, entregas: v } },
      })
    liga(true)
    pedidos.length = 0
    criado.avisa(ws, { tipo: 'entrega', entrega })
    await Bun.sleep(50)
    expect(pedidos).toHaveLength(1)
    expect(pedidos[0]?.url).toBe(UA.endpoint)
    // quem desligou o tipo de aviso não recebe
    liga(false)
    criado.avisa(ws, { tipo: 'entrega', entrega })
    await Bun.sleep(50)
    expect(pedidos).toHaveLength(1)
    liga(true)
    // o serviço diz que a inscrição morreu (410): ela some
    statusDoPush = 410
    criado.avisa(ws, { tipo: 'entrega', entrega })
    await Bun.sleep(50)
    expect(pedidos).toHaveLength(2)
    expect(banco.pushDe(ana.id)).toHaveLength(0)
  })
  test('the phone app registers the Expo token and receives the notice through it', async () => {
    const token = 'ExponentPushToken[cccccccccccccccccccccc]'
    expect((await pede('POST', '/api/push/app', { token: 'https://fcm.googleapis.com/x' })).status).toBe(400)
    expect((await pede('POST', '/api/push/app', { token }, false)).status).toBe(401)
    expect((await pede('POST', '/api/push/app', { token })).status).toBe(200)
    const ana = banco.pessoaPorEmail('ana@push.test')
    const [ag] = banco.agentes(ws)
    if (!ag || !ana) throw new Error('sem agente')
    expect(banco.pushDe(ana.id).map((i) => i.endpoint)).toContain(`expo:${token}`)
    const ex = banco.criaExecucao({ workspaceId: ws, agenteId: ag.id, pedido: 'p', titulo: 't' })
    const entrega = banco.criaEntrega({
      workspaceId: ws,
      agenteId: ag.id,
      execucaoId: ex.id,
      titulo: 'Planilha',
      formato: 'xlsx',
      caminho: 'x.xlsx',
      tamanho: 1,
    })
    pedidos.length = 0
    statusDoPush = 200
    criado.avisa(ws, { tipo: 'entrega', entrega })
    await Bun.sleep(50)
    expect(pedidos.map((x) => x.url)).toEqual(['https://exp.host/--/api/v2/push/send'])
    const corpo = JSON.parse(String(pedidos[0]?.init.body)) as { to: string; title: string }[]
    expect(corpo[0]?.to).toBe(token)
    expect(JSON.stringify(corpo)).not.toContain('Planilha')
    expect((await pede('DELETE', '/api/push/app', { token })).status).toBe(200)
    expect(banco.pushDe(ana.id)).toHaveLength(0)
  })

  test('the notice of an action that does not return only leads to the card, with nothing to approve in the notice', async () => {
    const token = 'ExponentPushToken[dddddddddddddddddddddd]'
    await pede('POST', '/api/push/app', { token })
    const ana = banco.pessoaPorEmail('ana@push.test')
    const [ag] = banco.agentes(ws)
    if (!ag || !ana) throw new Error('sem agente')
    const pref = banco.preferencias(ws, ana.id)
    banco.definePreferencias(ws, ana.id, {
      ...pref,
      notificacoes: { ...pref.notificacoes, tipos: { ...pref.notificacoes.tipos, aprovacoes: true } },
    })
    const ex = banco.criaExecucao({ workspaceId: ws, agenteId: ag.id, pedido: 'p', titulo: 't' })
    const ap = banco.criaAprovacao({
      workspaceId: ws,
      execucaoId: ex.id,
      agenteId: ag.id,
      conversaId: null,
      ferramenta: 'enviar_email',
      argumentos: {},
      titulo: 'Enviar e-mail ao cliente',
      resumo: '',
      risco: 'alto',
      motivo: 'Ação que não volta',
      liberavel: false,
      irreversivel: true,
      chamadaId: 'irrev-1',
    })
    pedidos.length = 0
    statusDoPush = 200
    criado.avisa(ws, { tipo: 'aprovacao', aprovacao: ap })
    await Bun.sleep(50)
    const aviso = JSON.parse(String(pedidos[0]?.init.body))[0] as Record<string, unknown>
    // abre o cartão na Caixa e não carrega nenhuma ação de aprovar
    expect(aviso.data).toEqual({ url: `/w/${ws}/caixa` })
    expect(aviso.title).toBe('broto.chat')
    expect(aviso.body).toBe('Um agente pede seu ok')
    expect(JSON.stringify(aviso)).not.toContain('Enviar e-mail ao cliente')
    for (const chave of ['categoryId', 'actions', 'buttons', 'aprovar'])
      expect(Object.keys(aviso)).not.toContain(chave)
    expect(String(aviso.body)).not.toContain('/api/')
    // nada foi decidido só por ter chegado o aviso
    expect(banco.aprovacao(ap.id)?.estado).toBe('pending')
    await pede('DELETE', '/api/push/app', { token })
  })
  test('the native app notice sends no title, error, text or agent name to the push service', async () => {
    const token = 'ExponentPushToken[eeeeeeeeeeeeeeeeeeeeee]'
    await pede('POST', '/api/push/app', { token })
    const ana = banco.pessoaPorEmail('ana@push.test')
    const [ag] = banco.agentes(ws)
    if (!ag || !ana) throw new Error('sem agente')
    const pref = banco.preferencias(ws, ana.id)
    banco.definePreferencias(ws, ana.id, {
      ...pref,
      notificacoes: {
        ...pref.notificacoes,
        tipos: { ...pref.notificacoes.tipos, aprovacoes: true, falhas: true, mencoes: true },
      },
    })
    const segredo = 'abc123segredo'
    const conversa = banco.criaConversa(ws, 'direta', ag.nome, [
      { tipo: 'pessoa', id: ana.id },
      { tipo: 'agente', id: ag.id },
    ])
    const ex = banco.criaExecucao({
      workspaceId: ws,
      agenteId: ag.id,
      conversaId: conversa.id,
      pedido: 'p',
      titulo: 'Backup do cliente Acme',
    })
    const ap = banco.criaAprovacao({
      workspaceId: ws,
      execucaoId: ex.id,
      agenteId: ag.id,
      conversaId: conversa.id,
      ferramenta: 'rodar_comando',
      argumentos: {},
      titulo: `Rodar \`curl -H "Authorization: Bearer ${segredo}"\``,
      resumo: '',
      risco: 'alto',
      motivo: 'comando',
      liberavel: true,
      irreversivel: false,
      chamadaId: 'segredo-1',
    })
    const mensagem = banco.criaMensagem({
      conversaId: conversa.id,
      autorTipo: 'agente',
      autorId: ag.id,
      texto: `@Ana a senha do painel é ${segredo}`,
    })
    const casos = [
      {
        aviso: { tipo: 'aprovacao', aprovacao: ap } as const,
        corpo: 'Um agente pede seu ok',
        url: `/w/${ws}/caixa`,
      },
      {
        aviso: {
          tipo: 'execucao',
          execucao: { ...ex, estado: 'falhou', erro: `token ${segredo} recusado` },
        } as const,
        corpo: 'Um agente não conseguiu terminar',
        url: `/w/${ws}/c/${conversa.id}`,
      },
      {
        aviso: { tipo: 'mensagem', conversaId: conversa.id, mensagem } as const,
        corpo: 'Você foi mencionado',
        url: `/w/${ws}/c/${conversa.id}`,
      },
    ]
    statusDoPush = 200
    for (const caso of casos) {
      pedidos.length = 0
      criado.avisa(ws, caso.aviso)
      await Bun.sleep(50)
      const doApp = pedidos.filter((x) => x.url === 'https://exp.host/--/api/v2/push/send')
      expect(doApp).toHaveLength(1)
      const corpo = String(doApp[0]?.init.body)
      for (const vazado of [segredo, ag.nome, 'Acme', 'Rodar', 'painel']) expect(corpo).not.toContain(vazado)
      expect(JSON.parse(corpo)[0]).toMatchObject({
        title: 'broto.chat',
        body: caso.corpo,
        data: { url: caso.url },
      })
    }
    await pede('DELETE', '/api/push/app', { token })
  })
  test('lists the devices without keys, stores the name, removes by code and sends a test notice', async () => {
    const corpo = { endpoint: UA.endpoint, keys: { p256dh: UA.p256dh, auth: UA.auth } }
    expect((await pede('GET', '/api/push/subscriptions', undefined, false)).status).toBe(401)
    expect((await pede('POST', '/api/push/test')).status).toBe(409)
    expect(
      (await pede('POST', '/api/push/subscriptions', { ...corpo, nome: '  iPhone da Ana ' })).status,
    ).toBe(200)
    // inscrever de novo sem nome mantém o nome
    await pede('POST', '/api/push/subscriptions', corpo)
    const l = await pede('GET', '/api/push/subscriptions')
    expect(l.status).toBe(200)
    expect(l.dados.aparelhos).toHaveLength(1)
    expect(l.dados.aparelhos[0]).toMatchObject({ nome: 'iPhone da Ana', app: false })
    const texto = JSON.stringify(l.dados)
    for (const segredo of [UA.endpoint, UA.p256dh, UA.auth]) expect(texto).not.toContain(segredo)
    statusDoPush = 201
    pedidos.length = 0
    const t = await pede('POST', '/api/push/test')
    expect(t.status).toBe(200)
    expect(t.dados).toMatchObject({ aparelhos: 1, enviados: 1 })
    expect(pedidos.map((x) => x.url)).toEqual([UA.endpoint])
    const de = await pede('POST', '/api/push/test')
    expect(de.status).toBe(429)
    expect(pedidos).toHaveLength(1)
    expect((await pede('DELETE', '/api/push/subscriptions/naoexiste')).status).toBe(404)
    expect((await pede('DELETE', `/api/push/subscriptions/${l.dados.aparelhos[0].id}`)).status).toBe(200)
    expect((await pede('GET', '/api/push/subscriptions')).dados.aparelhos).toHaveLength(0)
  })
})
