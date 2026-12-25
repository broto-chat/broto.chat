/**
 * Contas de IA (#140, ADR 0028): várias por workspace, ordem, renomear, remover com volta,
 * e a credencial só no cofre de segredos. Sem rede e sem banco externo.
 */

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, spyOn, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { ErroDeConta } from '@broto/engine'
import type { Agent } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'
import { createAiAccounts } from './composition/aiAccounts'
import { createLog } from './observability'

setDefaultTimeout(30_000)

const dir = temporaryFolder('broto-contas-ia-')
const cfg = config({
  DATA_DIR: dir,
  OLLAMA_URL: 'http://127.0.0.1:1',
  PUBLIC_URL: 'http://broto.test',
  CADASTRO_ABERTO: 'true',
  LIMITE_TENTATIVAS: '1000',
  MAX_CONTAS_IA: '5',
})
const database = new Db()
let app: ReturnType<typeof createApp>

beforeAll(async () => {
  app = createApp({ config: cfg, db: database, cifra: await createCipher('s'.repeat(32)) })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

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

const KEY = 'sk-ant-api03-SEGREDO-DE-TESTE-abcd1234'

describe('workspace secrets', () => {
  test('DELETE only accepts known names; the rest of the vault stays intact', async () => {
    const u = person()
    const id = (
      await u('POST', '/api/account/signup', {
        nome: 'Seg',
        email: 'seg@contas.test',
        senha: 'senha-bem-longa-1',
      })
    ).dados.workspaces[0].id
    database.saveSecret(id, 'conta-ia:abc', 'cifrado')
    expect((await u('DELETE', `/api/w/${id}/secrets/conta-ia:abc`)).status).toBe(400)
    expect(database.secret(id, 'conta-ia:abc')).toBe('cifrado')
    expect(database.events(id, 50, { tipo: 'segredo.apagado' })).toHaveLength(0)
    database.saveSecret(id, 'OPENAI_API_KEY', 'valor-secreto-xyz')
    expect((await u('DELETE', `/api/w/${id}/secrets/OPENAI_API_KEY`)).status).toBe(200)
    const deleted = database.events(id, 50, { tipo: 'segredo.apagado' })
    expect(deleted).toHaveLength(1)
    expect(deleted[0]?.resumo).toBe('Deleted OPENAI_API_KEY')
    expect(JSON.stringify(deleted)).not.toContain('valor-secreto-xyz')
    const other = person()
    const otherId = (
      await other('POST', '/api/account/signup', {
        nome: 'O',
        email: 'o2@contas.test',
        senha: 'senha-bem-longa-1',
      })
    ).dados.workspaces[0].id
    database.saveSecret(id, 'OPENAI_API_KEY', 'cifrado')
    expect((await other('DELETE', `/api/w/${id}/secrets/OPENAI_API_KEY`)).status).toBeGreaterThanOrEqual(403)
    expect(database.secret(id, 'OPENAI_API_KEY')).toBe('cifrado')
    expect(otherId).not.toBe(id)
  })
})

describe('AI accounts', () => {
  const owner = person()
  const other = person()
  let ws = ''
  let otherWs = ''
  const base = () => `/api/w/${ws}/ai-accounts`

  beforeAll(async () => {
    ws = (
      await owner('POST', '/api/account/signup', {
        nome: 'Dona',
        email: 'dona@contas.test',
        senha: 'senha-bem-longa-1',
      })
    ).dados.workspaces[0].id
    otherWs = (
      await other('POST', '/api/account/signup', {
        nome: 'Outra',
        email: 'outra@contas.test',
        senha: 'senha-bem-longa-1',
      })
    ).dados.workspaces[0].id
  })

  test('adds, lists in order and never returns the credential', async () => {
    const logs = [spyOn(console, 'log'), spyOn(console, 'error'), spyOn(console, 'warn')]
    const a = await owner('POST', base(), {
      provedor: 'anthropic',
      apelido: 'Pessoal',
      credencial: KEY,
      plano: 'Max',
    })
    const b = await owner('POST', base(), {
      provedor: 'anthropic',
      apelido: 'Trabalho',
      credencial: 'sk-ant-outra-9999',
    })
    expect(a.status).toBe(201)
    expect(a.dados.ordem).toBe(0)
    expect(b.dados.ordem).toBe(1)
    expect(a.dados.ultimos4).toBe('1234')
    const list = await owner('GET', base())
    expect(list.dados.map((x: Json) => x.apelido)).toEqual(['Pessoal', 'Trabalho'])
    for (const t of [a.texto, b.texto, list.texto]) {
      expect(t).not.toContain(KEY)
      expect(t).not.toContain('SEGREDO-DE-TESTE')
      expect(t).not.toContain('credencial')
    }
    // nada de credencial em log
    for (const l of logs) {
      expect(JSON.stringify(l.mock.calls)).not.toContain('SEGREDO-DE-TESTE')
      l.mockRestore()
    }
    // no cofre de segredos, e cifrada
    const saved = database.secret(ws, `conta-ia:${a.dados.id}`)
    expect(saved).toBeTruthy()
    expect(saved).not.toContain('SEGREDO-DE-TESTE')
    // o resto da API de leitura também não vaza
    for (const path of [`/api/w/${ws}`, `/api/w/${ws}/vault`]) {
      expect((await owner('GET', path)).texto).not.toContain('SEGREDO-DE-TESTE')
    }
  })

  test('validation error does not echo the credential', async () => {
    const r = await owner('POST', base(), { provedor: 'nao-existe', apelido: 'X', credencial: KEY })
    expect(r.status).toBe(400)
    expect(r.texto).not.toContain('SEGREDO-DE-TESTE')
  })

  test('anthropic without a key and repeated nickname are refused', async () => {
    expect((await owner('POST', base(), { provedor: 'anthropic', apelido: 'Sem chave' })).status).toBe(400)
    expect(
      (await owner('POST', base(), { provedor: 'anthropic', apelido: 'pessoal', credencial: 'x-1234' }))
        .status,
    ).toBe(409)
  })

  test('renames and deactivates', async () => {
    const [a] = (await owner('GET', base())).dados
    const r = await owner('PATCH', `${base()}/${a.id}`, { apelido: 'Casa', estado: 'desativada' })
    expect(r.status).toBe(200)
    expect(r.dados.apelido).toBe('Casa')
    expect(r.dados.estado).toBe('disabled')
    expect((await owner('PATCH', `${base()}/${a.id}`, { apelido: 'trabalho' })).status).toBe(409)
    // estado de limite e inválida só o servidor marca
    expect((await owner('PATCH', `${base()}/${a.id}`, { estado: 'limite' })).status).toBe(400)
  })

  test('reorders and refuses an incomplete list', async () => {
    const [a, b] = (await owner('GET', base())).dados
    expect((await owner('PATCH', `${base()}/reorder`, { ids: [a.id] })).status).toBe(400)
    expect((await owner('PATCH', `${base()}/reorder`, { ids: [a.id, a.id] })).status).toBe(400)
    const r = await owner('PATCH', `${base()}/reorder`, { ids: [b.id, a.id] })
    expect(r.status).toBe(200)
    expect(r.dados.map((x: Json) => x.apelido)).toEqual(['Trabalho', 'Casa'])
  })

  test('removes, disappears from the list and comes back; after the deadline the credential is deleted', async () => {
    const [b, a] = (await owner('GET', base())).dados
    expect((await owner('DELETE', `${base()}/${b.id}`)).status).toBe(200)
    expect((await owner('GET', base())).dados.map((x: Json) => x.id)).toEqual([a.id])
    const rollback = await owner('POST', `${base()}/${b.id}/restore`)
    expect(rollback.status).toBe(200)
    expect((await owner('GET', base())).dados.map((x: Json) => x.id)).toEqual([a.id, b.id])
    // remove de novo e passa do prazo
    await owner('DELETE', `${base()}/${b.id}`)
    const old = database.purgeRemovedAiAccounts(Date.now() + 1)
    expect(old.map((x) => x.id)).toEqual([b.id])
  })

  test('another workspace neither sees nor touches the accounts', async () => {
    const [a] = (await owner('GET', base())).dados
    expect((await other('GET', base())).status).toBeGreaterThanOrEqual(403)
    const herOwn = `/api/w/${otherWs}/ai-accounts`
    expect((await other('GET', herOwn)).dados).toEqual([])
    expect((await other('PATCH', `${herOwn}/${a.id}`, { apelido: 'invasion' })).status).toBe(404)
    expect((await other('DELETE', `${herOwn}/${a.id}`)).status).toBe(404)
    expect((await other('POST', `${herOwn}/${a.id}/restore`)).status).toBe(404)
  })

  test('short key does not show the last 4', async () => {
    const r = await owner('POST', base(), { provedor: 'openai', apelido: 'Curta', credencial: 'abc-1234' })
    expect(r.status).toBe(201)
    expect(r.dados.ultimos4).toBe('')
    expect(r.texto).not.toContain('abc-1234')
    await owner('DELETE', `${base()}/${r.dados.id}`)
  })

  test('invalid account only becomes active again by swapping the credential, which appears nowhere', async () => {
    const [a] = (await owner('GET', base())).dados
    database.updateAiAccount(a.id, { estado: 'invalid' })
    const logs = [spyOn(console, 'log'), spyOn(console, 'error'), spyOn(console, 'warn')]
    const without = await owner('PATCH', `${base()}/${a.id}`, { estado: 'ativa' })
    expect(without.status).toBe(409)
    const NEW = 'sk-ant-api03-NOVA-CHAVE-DE-TESTE-wxyz'
    const before = database.secret(ws, `conta-ia:${a.id}`)
    const r = await owner('PUT', `${base()}/${a.id}/credential`, { credencial: NEW })
    expect(r.status).toBe(200)
    expect(r.dados.estado).toBe('active')
    expect(r.dados.ultimos4).toBe('wxyz')
    expect(r.texto).not.toContain('NOVA-CHAVE')
    expect(database.secret(ws, `conta-ia:${a.id}`)).not.toBe(before)
    expect(JSON.stringify(database.events(ws, 100))).not.toContain('NOVA-CHAVE')
    for (const l of logs) {
      expect(JSON.stringify(l.mock.calls)).not.toContain('NOVA-CHAVE')
      l.mockRestore()
    }
    expect(
      (await other('PUT', `/api/w/${otherWs}/ai-accounts/${a.id}/credential`, { credencial: NEW })).status,
    ).toBe(404)
    expect((await owner('PUT', `${base()}/${a.id}/credential`, {})).status).toBe(400)
  })

  test('local account: address required and valid, optional key, trail, no network', async () => {
    const list = `/api/w/${otherWs}/ai-accounts`
    const create = (body: Json) => other('POST', list, body)
    expect((await create({ provedor: 'ollama', apelido: 'No address' })).status).toBe(400)
    for (const bad of [
      'localhost:11434',
      'ftp://x/v1',
      'http://eu:senha@localhost/v1',
      'lixo',
      'http://169.254.169.254/latest',
      'http://example.com/v1',
      'http://10.0.0.5:11434/v1',
      'http://qualquer.localhost:11434/v1',
    ])
      expect((await create({ provedor: 'ollama', apelido: 'Ruim', enderecoBase: bad })).status).toBe(400)
    expect(
      (
        await create({
          provedor: 'anthropic',
          apelido: 'Nuvem',
          credencial: KEY,
          enderecoBase: 'http://localhost:1/v1',
        })
      ).status,
    ).toBe(400)
    const ok = await create({
      provedor: 'ollama',
      apelido: 'Ollama do Mac',
      runtime: 'ollama',
      enderecoBase: 'http://localhost:11434/v1/',
      modelo: 'llama3.2',
    })
    expect(ok.status).toBe(201)
    expect(ok.dados.enderecoBase).toBe('http://localhost:11434/v1')
    expect(ok.dados.runtime).toBe('ollama')
    expect(ok.dados.modelo).toBe('llama3.2')
    expect(ok.dados.ultimos4).toBe('')
    expect((await other('GET', list)).dados.some((x: Json) => x.id === ok.dados.id)).toBe(true)
    expect((await other('DELETE', `${list}/${ok.dados.id}`)).status).toBe(200)
    const types = database.events(otherWs, 100).map((e) => e.tipo)
    expect(types).toContain('conta_ia.criada')
    expect(types).toContain('conta_ia.removida')
  })

  test('active local account becomes the engine address (no network)', async () => {
    const list = `/api/w/${otherWs}/ai-accounts`
    const c = await other('POST', list, {
      provedor: 'ollama',
      apelido: 'LM Studio',
      runtime: 'lmstudio',
      enderecoBase: 'http://localhost:1234/v1',
    })
    expect(c.status).toBe(201)
    const urls: string[] = []
    const f = spyOn(globalThis, 'fetch').mockImplementation((async (u: unknown) => {
      urls.push(String(u))
      return new Response(
        JSON.stringify({ choices: [{ message: { content: 'oi' }, finish_reason: 'stop' }], usage: {} }),
        { status: 200 },
      )
    }) as unknown as typeof fetch)
    try {
      const agent = { provedor: 'ollama', workspaceId: otherWs } as Parameters<typeof app.motor.provider>[0]
      await app.motor
        .provider(agent)
        .responde({ modelo: 'm', sistema: 's', turnos: [], ferramentas: [] } as never)
    } finally {
      f.mockRestore()
    }
    expect(urls[0]).toBe('http://localhost:1234/v1/chat/completions')
    await other('DELETE', `${list}/${c.dados.id}`)
  })

  test('OpenAI-compatible: only https and no runtime', async () => {
    const ok = await owner('POST', base(), {
      provedor: 'openai',
      apelido: 'OpenRouter',
      credencial: 'sk-or-teste-1234',
      enderecoBase: 'https://openrouter.ai/api/v1',
    })
    expect(ok.status).toBe(201)
    expect(ok.dados.enderecoBase).toBe('https://openrouter.ai/api/v1')
    for (const baseAddress of ['http://openrouter.ai/api/v1', 'https://x:y@openrouter.ai/v1', 'nada'])
      expect(
        (
          await owner('POST', base(), {
            provedor: 'openai',
            apelido: `C ${baseAddress}`,
            credencial: 'k',
            enderecoBase: baseAddress,
          })
        ).status,
      ).toBe(400)
    await owner('DELETE', `${base()}/${ok.dados.id}`)
  })

  test('OpenAI-compatible: refuses internal IP and localhost (SSRF, #1017)', async () => {
    for (const baseAddress of [
      'https://127.0.0.1/v1',
      'https://10.0.0.5/v1',
      'https://192.168.1.2:8443/v1',
      'https://[::1]/v1',
      'https://169.254.169.254/v1',
      'https://localhost/v1',
      'https://100.64.0.1/v1',
      'https://[::ffff:127.0.0.1]/v1',
      'https://[fd00::1]/v1',
    ])
      expect(
        (
          await owner('POST', base(), {
            provedor: 'openai',
            apelido: `I ${baseAddress}`,
            credencial: 'k',
            enderecoBase: baseAddress,
          })
        ).status,
      ).toBe(400)
    const open = await owner('POST', base(), {
      provedor: 'openai',
      apelido: 'Public IP',
      credencial: 'k',
      enderecoBase: 'https://8.8.8.8/v1',
    })
    expect(open.status).toBe(201)
    await owner('DELETE', `${base()}/${open.dados.id}`)
  })

  test('editing the account does not change the address: PATCH ignores internal enderecoBase', async () => {
    const c = await owner('POST', base(), {
      provedor: 'openai',
      apelido: 'Edit address',
      credencial: 'k',
      enderecoBase: 'https://openrouter.ai/api/v1',
    })
    expect(c.status).toBe(201)
    for (const baseAddress of ['https://127.0.0.1/v1', 'https://10.0.0.5/v1', 'https://[::1]/v1']) {
      const r = await owner('PATCH', `${base()}/${c.dados.id}`, { enderecoBase: baseAddress })
      expect(r.dados.enderecoBase).toBe('https://openrouter.ai/api/v1')
    }
    await owner('DELETE', `${base()}/${c.dados.id}`)
  })

  test('cap of accounts in use: 409 in Portuguese', async () => {
    let r = { status: 201 } as { status: number; dados?: Json }
    for (let i = 0; i < 6 && r.status === 201; i++)
      r = await owner('POST', base(), {
        provedor: 'ollama',
        apelido: `Local ${i}`,
        enderecoBase: 'http://localhost:11434/v1',
      })
    expect(r.status).toBe(409)
    expect(r.dados.erro ?? r.dados.mensagem ?? JSON.stringify(r.dados)).toContain('contas de IA')
    const list = (await owner('GET', base())).dados
    expect(list.length).toBe(5)
    // restaurar também respeita o teto
    const target = list[list.length - 1]
    await owner('DELETE', `${base()}/${target.id}`)
    await owner('POST', base(), {
      provedor: 'ollama',
      apelido: 'Ocupa a vaga',
      enderecoBase: 'http://localhost:11434/v1',
    })
    expect((await owner('POST', `${base()}/${target.id}/restore`)).status).toBe(409)
  })

  test('no login it does not open', async () => {
    const anonimo = person()
    expect((await anonimo('GET', base())).status).toBe(401)
  })

  test('stays in the trail, without the credential', async () => {
    const events = database.events(ws, 100)
    expect(events.some((e) => e.tipo === 'conta_ia.criada')).toBe(true)
    expect(JSON.stringify(events)).not.toContain('SEGREDO-DE-TESTE')
  })
})

describe('local runtimes (#254)', () => {
  const fake = (async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url)
    if (u.includes(':11434/v1/models')) return Response.json({ data: [{ id: 'llama3.1:8b' }] })
    if (u.endsWith('/chat/completions') && init?.method === 'POST')
      return Response.json({
        choices: [
          {
            message: {
              tool_calls: [{ function: { name: 'say_hello', arguments: '{"nome":"teste"}' } }],
            },
          },
        ],
      })
    throw new Error('sem rede')
  }) as typeof fetch

  const withFake = async () => {
    const dir2 = temporaryFolder('broto-locais-')
    const a = createApp({
      config: config({ DATA_DIR: dir2, PUBLIC_URL: 'http://broto.test', CADASTRO_ABERTO: 'true' }),
      db: new Db(),
      cifra: await createCipher('s'.repeat(32)),
      buscaLocal: fake,
    })
    return { a, dir2 }
  }

  test('lists what it found and tests the capability, only on 127.0.0.1', async () => {
    const { a, dir2 } = await withFake()
    let cookie = ''
    const call = async (m: string, p: string, body?: unknown) => {
      const r = await a.app.request(p, {
        method: m,
        headers: { 'content-type': 'application/json', cookie },
        ...(body ? { body: JSON.stringify(body) } : {}),
      })
      const sc = r.headers.get('set-cookie')
      if (sc) cookie = sc.split(';')[0] ?? ''
      return { status: r.status, dados: (await r.json().catch(() => null)) as Json }
    }
    const cad = await call('POST', '/api/account/signup', {
      nome: 'Ana',
      email: 'ana@locais.test',
      senha: 'senha-bem-longa-1',
    })
    expect(cad.status).toBeLessThan(300)
    const slug = cad.dados.workspaces[0].id
    const l = await call('GET', `/api/w/${slug}/ai-accounts/local`)
    expect(l.status).toBe(200)
    expect(l.dados.runtimes).toHaveLength(1)
    expect(l.dados.runtimes[0].nome).toBe('Ollama')
    const t = await call('POST', `/api/w/${slug}/ai-accounts/local/test`, {
      base: 'http://127.0.0.1:11434/v1',
      modelo: 'llama3.1:8b',
    })
    expect(t.dados.capacidade).toBe('bom_com_ferramentas')
    const outside = await call('POST', `/api/w/${slug}/ai-accounts/local/test`, {
      base: 'http://10.0.0.5:11434/v1',
      modelo: 'x',
    })
    expect(outside.status).toBe(400)
    a.encerra()
    rmSync(dir2, { recursive: true, force: true })
  })
})

describe('old accounts with an internal address (#1019)', () => {
  const u = person()
  let ws = ''
  let wsId: string
  beforeAll(async () => {
    ws = (
      await u('POST', '/api/account/signup', {
        nome: 'Antiga',
        email: 'antiga@contas.test',
        senha: 'senha-bem-longa-1',
      })
    ).dados.workspaces[0].id
    wsId = ws
  })
  const save = (nickname: string, baseAddress: string) =>
    database.createAiAccount({
      workspaceId: wsId,
      provedor: 'openai',
      apelido: nickname,
      email: '',
      plano: '',
      ultimos4: '',
      criadoPor: null,
      enderecoBase: baseAddress,
    })

  test('on startup, an account with an internal address stops with a reason and leaves a trail; the public one stays active', () => {
    const interna = save('Interna', 'https://10.0.0.5/v1')
    const metadados = save('Metadados', 'https://169.254.169.254/v1')
    const open = save('Publica', 'https://openrouter.ai/api/v1')
    app.confereContasIaAntigas()
    expect(database.aiAccount(interna.id)?.estado).toBe('invalid')
    expect(database.aiAccount(interna.id)?.motivo).toContain('internal network')
    expect(database.aiAccount(metadados.id)?.estado).toBe('invalid')
    expect(database.aiAccount(open.id)?.estado).toBe('active')
    const trace = database.events(wsId, 50, { tipo: 'conta_ia.endereco_recusado' })
    expect(trace).toHaveLength(2)
    // rodar de novo não duplica o rastro
    app.confereContasIaAntigas()
    expect(database.events(wsId, 50, { tipo: 'conta_ia.endereco_recusado' })).toHaveLength(2)
  })

  test('the list also checks, and reactivating with the refused address gives 409 with the reason', async () => {
    const c = save('Local', 'https://192.168.0.9/v1')
    const list = await u('GET', `/api/w/${wsId}/ai-accounts`)
    const v = list.dados.find((x: Json) => x.id === c.id)
    expect(v.estado).toBe('invalid')
    expect(v.motivo).toContain('internal network')
    const r = await u('PATCH', `/api/w/${wsId}/ai-accounts/${c.id}`, { estado: 'ativa' })
    expect(r.status).toBe(409)
    expect(r.dados.erro ?? r.texto).toContain('rede interna')
  })

  test('account stopped for another reason and local account are not touched', async () => {
    const other = save('Sem acesso', 'https://10.1.1.1/v1')
    database.updateAiAccount(other.id, { estado: 'invalid', motivo: 'A chave foi recusada.' })
    const local = database.createAiAccount({
      workspaceId: wsId,
      provedor: 'ollama',
      apelido: 'Ollama',
      email: '',
      plano: '',
      ultimos4: '',
      criadoPor: null,
      enderecoBase: 'http://127.0.0.1:11434/v1',
    })
    app.confereContasIaAntigas()
    expect(database.aiAccount(other.id)?.motivo).toBe('A chave foi recusada.')
    expect(database.aiAccount(local.id)?.estado).toBe('active')
  })
})

describe('usage and failover by account', () => {
  const owner = person()
  const stranger = person()
  let ws = ''

  beforeAll(async () => {
    const signup = async (u: ReturnType<typeof person>, email: string) =>
      (await u('POST', '/api/account/signup', { nome: 'U', email, senha: 'senha-bem-longa-1' })).dados
        .workspaces[0].id
    ws = await signup(owner, 'uso@contas.test')
    await signup(stranger, 'fora-uso@contas.test')
  })

  test('limit moves to the next account, shows the windows and keeps the key out of the logs', async () => {
    const written: string[] = []
    const output = spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      written.push(String(chunk))
      return true
    })
    const add = async (nickname: string, credential: string) =>
      (
        await owner('POST', `/api/w/${ws}/ai-accounts`, {
          provedor: 'anthropic',
          apelido: nickname,
          credencial: credential,
        })
      ).dados
    const first = await add('Primeira', KEY)
    const second = await add('Segunda', 'sk-ant-api03-OUTRA-DE-TESTE-wxyz9876')
    const keys = new Map([
      [`${ws}:conta-ia:${first.id}`, KEY],
      [`${ws}:conta-ia:${second.id}`, 'sk-ant-api03-OUTRA-DE-TESTE-wxyz9876'],
    ])
    const accounts = createAiAccounts({
      db: database,
      cfg,
      chaves: keys,
      loginsClaude: {} as never,
      log: createLog('debug', 'json'),
      avisa: () => {},
    })
    const agent = { workspaceId: ws, provedor: 'anthropic', contaIaId: null } as unknown as Agent
    const chosen = () => {
      const c = accounts.contaPara(agent, new Set())
      return c.tipo === 'conta' ? c.id : c.tipo
    }
    expect(chosen()).toBe(first.id)
    accounts.marcaConta(
      first.id,
      'limite_esgotado',
      Date.now() + 3600_000,
      new ErroDeConta('limite_esgotado', 'Anthropic', `429 for key ${KEY}`),
    )
    expect(chosen()).toBe(second.id)
    accounts.contaUso(second.id, [
      { tipo: 'janela5h', percentual: 46, voltaEm: Date.now() + 3600_000 },
      { tipo: 'semana', percentual: 25, voltaEm: Date.now() - 1 },
    ])
    output.mockRestore()

    expect(written.join('')).toContain('AI account stopped')
    expect(written.join('')).not.toContain('SEGREDO-DE-TESTE')
    const r = await owner('GET', `/api/w/${ws}/ai-accounts/usage`)
    expect(r.status).toBe(200)
    expect(r.dados[1]).toMatchObject({
      contaId: second.id,
      janela5h: { percentual: 46, execucoes: 0 },
      semana: { percentual: null, voltaEm: null },
      agentes: [],
    })
    expect(r.texto).not.toContain('SEGREDO-DE-TESTE')
    expect((await stranger('GET', `/api/w/${ws}/ai-accounts/usage`)).status).toBeGreaterThanOrEqual(403)
  })
})
