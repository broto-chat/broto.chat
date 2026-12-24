import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'
import { createClouds, hostName } from './cloud'

const dir = temporaryFolder('broto-nuvem-')
const database = new Db()
// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any
const calls: { metodo: string; url: string; corpo: Json; auth: string | null }[] = []
const fake: typeof fetch = (async (url: string | URL | Request, init?: RequestInit) => {
  const u = String(url)
  calls.push({
    metodo: init?.method ?? 'GET',
    url: u,
    corpo: init?.body ? JSON.parse(String(init.body)) : null,
    auth: new Headers(init?.headers).get('authorization'),
  })
  if (init?.method === 'POST') return Response.json({ droplet: { id: 4242 } }, { status: 202 })
  if (init?.method === 'DELETE') return new Response(null, { status: 204 })
  if (u.includes('/sizes'))
    return Response.json({
      sizes: [
        { slug: 's-2vcpu-4gb', price_monthly: 24 },
        { slug: 's-4vcpu-8gb', price_monthly: 48 },
        { slug: 's-1vcpu-1gb', price_monthly: 6 },
      ],
    })
  if (u.includes('/server_types'))
    return Response.json({
      server_types: [
        {
          name: 'cpx21',
          prices: [{ price_monthly: { gross: '9.5100' } }, { price_monthly: { gross: '8.4900' } }],
        },
      ],
    })
  return Response.json({ droplet: { networks: { v4: [{ type: 'public', ip_address: '203.0.113.7' }] } } })
}) as typeof fetch

let app: ReturnType<typeof createApp>
let cookie = ''
let ws = ''
const request = async (method: string, path: string, body?: unknown) => {
  const r = await app.app.request(path, {
    method: method,
    headers: { 'content-type': 'application/json', cookie },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const sc = r.headers.get('set-cookie')
  if (sc) cookie = sc.split(';')[0] ?? ''
  const type = r.headers.get('content-type') ?? ''
  return { status: r.status, dados: (type.includes('json') ? await r.json() : await r.text()) as Json }
}

beforeAll(async () => {
  const cfg = config({
    DATA_DIR: dir,
    OLLAMA_URL: 'http://127.0.0.1:1',
    PUBLIC_URL: 'https://broto.exemplo.com',
  })
  app = createApp({
    config: cfg,
    db: database,
    cifra: await createCipher('z'.repeat(32)),
    nuvens: createClouds(fake),
  })
  const r = await request('POST', '/api/account/signup', {
    nome: 'Rita',
    email: 'rita@ex.com',
    senha: '12345678',
  })
  ws = r.dados.workspaces[0].id
})

afterAll(() => {
  app.maquinas.encerra()
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

describe('cloud machines', () => {
  test('the installer goes out with the server address and the program is a single file', async () => {
    const sh = await request('GET', '/api/machine/install.sh')
    expect(sh.dados).toContain('SERVIDOR="https://broto.exemplo.com"')
    expect(sh.dados).not.toContain('__SERVIDOR__')
    const js = await request('GET', '/api/machine/program.js')
    expect(js.status).toBe(200)
    expect(js.dados).toContain('broto-maquina')
    expect(js.dados).not.toContain('@broto/types')
    const man = await request('GET', '/api/machine/program.json')
    expect(man.status).toBe(200)
    expect(man.dados.sha256).toBe(new Bun.CryptoHasher('sha256').update(js.dados).digest('hex'))
    expect(man.dados.protocolo).toBeGreaterThan(0)
  })

  test('without the key in the vault, asks to store it first', async () => {
    const r = await request('POST', `/api/w/${ws}/machines`, {
      nome: 'Nuvem',
      tipo: 'cloud',
      provedor: 'digitalocean',
    })
    expect(r.status).toBe(400)
    expect(r.dados.erro).toContain('DIGITALOCEAN_TOKEN')
    const n = await request('GET', `/api/w/${ws}/clouds`)
    expect(n.dados.publico).toBe(true)
    expect(n.dados.provedores.find((p: Json) => p.id === 'digitalocean').temChave).toBe(false)
  })

  test('creates the VPS with the cloud-init that connects back, and deleting the machine deletes the VPS', async () => {
    await request('POST', `/api/w/${ws}/vault`, {
      tipo: 'chave',
      nome: 'DIGITALOCEAN_TOKEN',
      valor: 'dop_v1_teste',
      agentes: [],
    })
    const r = await request('POST', `/api/w/${ws}/machines`, {
      nome: 'Máquina da Seiva',
      tipo: 'cloud',
      provedor: 'digitalocean',
      regiao: 'nyc3',
    })
    expect(r.status).toBe(201)
    expect(r.dados.maquina.nuvem).toMatchObject({
      provedor: 'digitalocean',
      idExterno: '4242',
      regiao: 'nyc3',
    })
    expect(r.dados.token).toBeUndefined()
    const create = calls.find((c) => c.metodo === 'POST')
    expect(create?.auth).toBe('Bearer dop_v1_teste')
    expect(create?.corpo.name).toBe(hostName('Máquina da Seiva', r.dados.maquina.id))
    expect(create?.corpo.user_data).toContain('https://broto.exemplo.com/api/machine/install.sh')
    expect(create?.corpo.user_data).toContain('--tela --dev --servico')
    const del = await request('DELETE', `/api/w/${ws}/machines/${r.dados.maquina.id}`)
    expect(del.status).toBe(200)
    expect(calls.some((c) => c.metodo === 'DELETE' && c.url.endsWith('/droplets/4242'))).toBe(true)
  })

  test('the price of each size comes from the provider, only for the sizes the screen offers', async () => {
    // sem a chave no cofre, sem preço (e sem erro)
    expect((await request('GET', `/api/w/${ws}/clouds/hetzner/prices`)).dados).toEqual({})
    const [digital, hetzner] = createClouds(fake)
    expect(await digital?.precoMensalEmDolar('t')).toMatchObject({ 's-2vcpu-4gb': 24, 's-4vcpu-8gb': 48 })
    // na Hetzner o preço muda pela região: fica o menor
    expect((await hetzner?.precoMensalEmDolar('t'))?.cpx21).toBe(8.49)
    expect((await request('GET', `/api/w/${ws}/clouds/digitalocean/prices`)).dados).toEqual({
      's-2vcpu-4gb': 24,
      's-4vcpu-8gb': 48,
    })
    expect((await request('GET', `/api/w/${ws}/clouds/outra/prices`)).status).toBe(404)
  })

  test('the VPS name only has letters, numbers and hyphen', () => {
    expect(hostName('Máquina  da Seiva!', 'abc123XYZ')).toBe('broto-maquina-da-seiva-123xyz')
  })
})
