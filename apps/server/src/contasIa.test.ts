/**
 * Contas de IA (#140, ADR 0028): várias por workspace, ordem, renomear, remover com volta,
 * e a credencial só no cofre de segredos. Sem rede e sem banco externo.
 */

import { afterAll, beforeAll, describe, expect, setDefaultTimeout, spyOn, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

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
const banco = new Db()
let app: ReturnType<typeof createApp>

beforeAll(async () => {
  app = createApp({ config: cfg, db: banco, cifra: await createCipher('s'.repeat(32)) })
})
afterAll(() => {
  app.encerra()
  rmSync(dir, { recursive: true, force: true })
})

// biome-ignore lint/suspicious/noExplicitAny: respostas de teste, conferidas com expect
type Json = any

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

const CHAVE = 'sk-ant-api03-SEGREDO-DE-TESTE-abcd1234'

describe('workspace secrets', () => {
  test('DELETE only accepts known names; the rest of the vault stays intact', async () => {
    const u = pessoa()
    const id = (
      await u('POST', '/api/account/signup', {
        nome: 'Seg',
        email: 'seg@contas.test',
        senha: 'senha-bem-longa-1',
      })
    ).dados.workspaces[0].id
    banco.saveSecret(id, 'conta-ia:abc', 'cifrado')
    expect((await u('DELETE', `/api/w/${id}/secrets/conta-ia:abc`)).status).toBe(400)
    expect(banco.secret(id, 'conta-ia:abc')).toBe('cifrado')
    expect(banco.events(id, 50, { tipo: 'segredo.apagado' })).toHaveLength(0)
    banco.saveSecret(id, 'OPENAI_API_KEY', 'valor-secreto-xyz')
    expect((await u('DELETE', `/api/w/${id}/secrets/OPENAI_API_KEY`)).status).toBe(200)
    const apagados = banco.events(id, 50, { tipo: 'segredo.apagado' })
    expect(apagados).toHaveLength(1)
    expect(apagados[0]?.resumo).toBe('Deleted OPENAI_API_KEY')
    expect(JSON.stringify(apagados)).not.toContain('valor-secreto-xyz')
    const outro = pessoa()
    const idOutro = (
      await outro('POST', '/api/account/signup', {
        nome: 'O',
        email: 'o2@contas.test',
        senha: 'senha-bem-longa-1',
      })
    ).dados.workspaces[0].id
    banco.saveSecret(id, 'OPENAI_API_KEY', 'cifrado')
    expect((await outro('DELETE', `/api/w/${id}/secrets/OPENAI_API_KEY`)).status).toBeGreaterThanOrEqual(403)
    expect(banco.secret(id, 'OPENAI_API_KEY')).toBe('cifrado')
    expect(idOutro).not.toBe(id)
  })
})

describe('AI accounts', () => {
  const dona = pessoa()
  const outra = pessoa()
  let ws = ''
  let wsOutra = ''
  const base = () => `/api/w/${ws}/ai-accounts`

  beforeAll(async () => {
    ws = (
      await dona('POST', '/api/account/signup', {
        nome: 'Dona',
        email: 'dona@contas.test',
        senha: 'senha-bem-longa-1',
      })
    ).dados.workspaces[0].id
    wsOutra = (
      await outra('POST', '/api/account/signup', {
        nome: 'Outra',
        email: 'outra@contas.test',
        senha: 'senha-bem-longa-1',
      })
    ).dados.workspaces[0].id
  })

  test('adds, lists in order and never returns the credential', async () => {
    const logs = [spyOn(console, 'log'), spyOn(console, 'error'), spyOn(console, 'warn')]
    const a = await dona('POST', base(), {
      provedor: 'anthropic',
      apelido: 'Pessoal',
      credencial: CHAVE,
      plano: 'Max',
    })
    const b = await dona('POST', base(), {
      provedor: 'anthropic',
      apelido: 'Trabalho',
      credencial: 'sk-ant-outra-9999',
    })
    expect(a.status).toBe(201)
    expect(a.dados.ordem).toBe(0)
    expect(b.dados.ordem).toBe(1)
    expect(a.dados.ultimos4).toBe('1234')
    const lista = await dona('GET', base())
    expect(lista.dados.map((x: Json) => x.apelido)).toEqual(['Pessoal', 'Trabalho'])
    for (const t of [a.texto, b.texto, lista.texto]) {
      expect(t).not.toContain(CHAVE)
      expect(t).not.toContain('SEGREDO-DE-TESTE')
      expect(t).not.toContain('credencial')
    }
    // nada de credencial em log
    for (const l of logs) {
      expect(JSON.stringify(l.mock.calls)).not.toContain('SEGREDO-DE-TESTE')
      l.mockRestore()
    }
    // no cofre de segredos, e cifrada
    const guardado = banco.secret(ws, `conta-ia:${a.dados.id}`)
    expect(guardado).toBeTruthy()
    expect(guardado).not.toContain('SEGREDO-DE-TESTE')
    // o resto da API de leitura também não vaza
    for (const caminho of [`/api/w/${ws}`, `/api/w/${ws}/vault`]) {
      expect((await dona('GET', caminho)).texto).not.toContain('SEGREDO-DE-TESTE')
    }
  })

  test('validation error does not echo the credential', async () => {
    const r = await dona('POST', base(), { provedor: 'nao-existe', apelido: 'X', credencial: CHAVE })
    expect(r.status).toBe(400)
    expect(r.texto).not.toContain('SEGREDO-DE-TESTE')
  })

  test('anthropic without a key and repeated nickname are refused', async () => {
    expect((await dona('POST', base(), { provedor: 'anthropic', apelido: 'Sem chave' })).status).toBe(400)
    expect(
      (await dona('POST', base(), { provedor: 'anthropic', apelido: 'pessoal', credencial: 'x-1234' }))
        .status,
    ).toBe(409)
  })

  test('renames and deactivates', async () => {
    const [a] = (await dona('GET', base())).dados
    const r = await dona('PATCH', `${base()}/${a.id}`, { apelido: 'Casa', estado: 'desativada' })
    expect(r.status).toBe(200)
    expect(r.dados.apelido).toBe('Casa')
    expect(r.dados.estado).toBe('disabled')
    expect((await dona('PATCH', `${base()}/${a.id}`, { apelido: 'trabalho' })).status).toBe(409)
    // estado de limite e inválida só o servidor marca
    expect((await dona('PATCH', `${base()}/${a.id}`, { estado: 'limite' })).status).toBe(400)
  })

  test('reorders and refuses an incomplete list', async () => {
    const [a, b] = (await dona('GET', base())).dados
    expect((await dona('PATCH', `${base()}/reorder`, { ids: [a.id] })).status).toBe(400)
    expect((await dona('PATCH', `${base()}/reorder`, { ids: [a.id, a.id] })).status).toBe(400)
    const r = await dona('PATCH', `${base()}/reorder`, { ids: [b.id, a.id] })
    expect(r.status).toBe(200)
    expect(r.dados.map((x: Json) => x.apelido)).toEqual(['Trabalho', 'Casa'])
  })

  test('removes, disappears from the list and comes back; after the deadline the credential is deleted', async () => {
    const [b, a] = (await dona('GET', base())).dados
    expect((await dona('DELETE', `${base()}/${b.id}`)).status).toBe(200)
    expect((await dona('GET', base())).dados.map((x: Json) => x.id)).toEqual([a.id])
    const volta = await dona('POST', `${base()}/${b.id}/restore`)
    expect(volta.status).toBe(200)
    expect((await dona('GET', base())).dados.map((x: Json) => x.id)).toEqual([a.id, b.id])
    // remove de novo e passa do prazo
    await dona('DELETE', `${base()}/${b.id}`)
    const velhas = banco.purgeRemovedAiAccounts(Date.now() + 1)
    expect(velhas.map((x) => x.id)).toEqual([b.id])
  })

  test('another workspace neither sees nor touches the accounts', async () => {
    const [a] = (await dona('GET', base())).dados
    expect((await outra('GET', base())).status).toBeGreaterThanOrEqual(403)
    const dela = `/api/w/${wsOutra}/ai-accounts`
    expect((await outra('GET', dela)).dados).toEqual([])
    expect((await outra('PATCH', `${dela}/${a.id}`, { apelido: 'invasion' })).status).toBe(404)
    expect((await outra('DELETE', `${dela}/${a.id}`)).status).toBe(404)
    expect((await outra('POST', `${dela}/${a.id}/restore`)).status).toBe(404)
  })

  test('short key does not show the last 4', async () => {
    const r = await dona('POST', base(), { provedor: 'openai', apelido: 'Curta', credencial: 'abc-1234' })
    expect(r.status).toBe(201)
    expect(r.dados.ultimos4).toBe('')
    expect(r.texto).not.toContain('abc-1234')
    await dona('DELETE', `${base()}/${r.dados.id}`)
  })

  test('invalid account only becomes active again by swapping the credential, which appears nowhere', async () => {
    const [a] = (await dona('GET', base())).dados
    banco.updateAiAccount(a.id, { estado: 'invalid' })
    const logs = [spyOn(console, 'log'), spyOn(console, 'error'), spyOn(console, 'warn')]
    const sem = await dona('PATCH', `${base()}/${a.id}`, { estado: 'ativa' })
    expect(sem.status).toBe(409)
    const NOVA = 'sk-ant-api03-NOVA-CHAVE-DE-TESTE-wxyz'
    const antes = banco.secret(ws, `conta-ia:${a.id}`)
    const r = await dona('PUT', `${base()}/${a.id}/credential`, { credencial: NOVA })
    expect(r.status).toBe(200)
    expect(r.dados.estado).toBe('active')
    expect(r.dados.ultimos4).toBe('wxyz')
    expect(r.texto).not.toContain('NOVA-CHAVE')
    expect(banco.secret(ws, `conta-ia:${a.id}`)).not.toBe(antes)
    expect(JSON.stringify(banco.events(ws, 100))).not.toContain('NOVA-CHAVE')
    for (const l of logs) {
      expect(JSON.stringify(l.mock.calls)).not.toContain('NOVA-CHAVE')
      l.mockRestore()
    }
    expect(
      (await outra('PUT', `/api/w/${wsOutra}/ai-accounts/${a.id}/credential`, { credencial: NOVA })).status,
    ).toBe(404)
    expect((await dona('PUT', `${base()}/${a.id}/credential`, {})).status).toBe(400)
  })

  test('local account: address required and valid, optional key, trail, no network', async () => {
    const lista = `/api/w/${wsOutra}/ai-accounts`
    const cria = (corpo: Json) => outra('POST', lista, corpo)
    expect((await cria({ provedor: 'ollama', apelido: 'No address' })).status).toBe(400)
    for (const ruim of [
      'localhost:11434',
      'ftp://x/v1',
      'http://eu:senha@localhost/v1',
      'lixo',
      'http://169.254.169.254/latest',
      'http://example.com/v1',
      'http://10.0.0.5:11434/v1',
      'http://qualquer.localhost:11434/v1',
    ])
      expect((await cria({ provedor: 'ollama', apelido: 'Ruim', enderecoBase: ruim })).status).toBe(400)
    expect(
      (
        await cria({
          provedor: 'anthropic',
          apelido: 'Nuvem',
          credencial: CHAVE,
          enderecoBase: 'http://localhost:1/v1',
        })
      ).status,
    ).toBe(400)
    const ok = await cria({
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
    expect((await outra('GET', lista)).dados.some((x: Json) => x.id === ok.dados.id)).toBe(true)
    expect((await outra('DELETE', `${lista}/${ok.dados.id}`)).status).toBe(200)
    const tipos = banco.events(wsOutra, 100).map((e) => e.tipo)
    expect(tipos).toContain('conta_ia.criada')
    expect(tipos).toContain('conta_ia.removida')
  })

  test('active local account becomes the engine address (no network)', async () => {
    const lista = `/api/w/${wsOutra}/ai-accounts`
    const c = await outra('POST', lista, {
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
      const agente = { provedor: 'ollama', workspaceId: wsOutra } as Parameters<typeof app.motor.provider>[0]
      await app.motor
        .provider(agente)
        .responde({ modelo: 'm', sistema: 's', turnos: [], ferramentas: [] } as never)
    } finally {
      f.mockRestore()
    }
    expect(urls[0]).toBe('http://localhost:1234/v1/chat/completions')
    await outra('DELETE', `${lista}/${c.dados.id}`)
  })

  test('OpenAI-compatible: only https and no runtime', async () => {
    const ok = await dona('POST', base(), {
      provedor: 'openai',
      apelido: 'OpenRouter',
      credencial: 'sk-or-teste-1234',
      enderecoBase: 'https://openrouter.ai/api/v1',
    })
    expect(ok.status).toBe(201)
    expect(ok.dados.enderecoBase).toBe('https://openrouter.ai/api/v1')
    for (const enderecoBase of ['http://openrouter.ai/api/v1', 'https://x:y@openrouter.ai/v1', 'nada'])
      expect(
        (
          await dona('POST', base(), {
            provedor: 'openai',
            apelido: `C ${enderecoBase}`,
            credencial: 'k',
            enderecoBase,
          })
        ).status,
      ).toBe(400)
    await dona('DELETE', `${base()}/${ok.dados.id}`)
  })

  test('OpenAI-compatible: refuses internal IP and localhost (SSRF, #1017)', async () => {
    for (const enderecoBase of [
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
          await dona('POST', base(), {
            provedor: 'openai',
            apelido: `I ${enderecoBase}`,
            credencial: 'k',
            enderecoBase,
          })
        ).status,
      ).toBe(400)
    const publico = await dona('POST', base(), {
      provedor: 'openai',
      apelido: 'Public IP',
      credencial: 'k',
      enderecoBase: 'https://8.8.8.8/v1',
    })
    expect(publico.status).toBe(201)
    await dona('DELETE', `${base()}/${publico.dados.id}`)
  })

  test('editing the account does not change the address: PATCH ignores internal enderecoBase', async () => {
    const c = await dona('POST', base(), {
      provedor: 'openai',
      apelido: 'Edit address',
      credencial: 'k',
      enderecoBase: 'https://openrouter.ai/api/v1',
    })
    expect(c.status).toBe(201)
    for (const enderecoBase of ['https://127.0.0.1/v1', 'https://10.0.0.5/v1', 'https://[::1]/v1']) {
      const r = await dona('PATCH', `${base()}/${c.dados.id}`, { enderecoBase })
      expect(r.dados.enderecoBase).toBe('https://openrouter.ai/api/v1')
    }
    await dona('DELETE', `${base()}/${c.dados.id}`)
  })

  test('cap of accounts in use: 409 in Portuguese', async () => {
    let r = { status: 201 } as { status: number; dados?: Json }
    for (let i = 0; i < 6 && r.status === 201; i++)
      r = await dona('POST', base(), {
        provedor: 'ollama',
        apelido: `Local ${i}`,
        enderecoBase: 'http://localhost:11434/v1',
      })
    expect(r.status).toBe(409)
    expect(r.dados.erro ?? r.dados.mensagem ?? JSON.stringify(r.dados)).toContain('contas de IA')
    const lista = (await dona('GET', base())).dados
    expect(lista.length).toBe(5)
    // restaurar também respeita o teto
    const alvo = lista[lista.length - 1]
    await dona('DELETE', `${base()}/${alvo.id}`)
    await dona('POST', base(), {
      provedor: 'ollama',
      apelido: 'Ocupa a vaga',
      enderecoBase: 'http://localhost:11434/v1',
    })
    expect((await dona('POST', `${base()}/${alvo.id}/restore`)).status).toBe(409)
  })

  test('no login it does not open', async () => {
    const anonimo = pessoa()
    expect((await anonimo('GET', base())).status).toBe(401)
  })

  test('stays in the trail, without the credential', async () => {
    const eventos = banco.events(ws, 100)
    expect(eventos.some((e) => e.tipo === 'conta_ia.criada')).toBe(true)
    expect(JSON.stringify(eventos)).not.toContain('SEGREDO-DE-TESTE')
  })
})

describe('local runtimes (#254)', () => {
  const falso = (async (url: string | URL | Request, init?: RequestInit) => {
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

  const comFalso = async () => {
    const dir2 = temporaryFolder('broto-locais-')
    const a = createApp({
      config: config({ DATA_DIR: dir2, PUBLIC_URL: 'http://broto.test', CADASTRO_ABERTO: 'true' }),
      db: new Db(),
      cifra: await createCipher('s'.repeat(32)),
      buscaLocal: falso,
    })
    return { a, dir2 }
  }

  test('lists what it found and tests the capability, only on 127.0.0.1', async () => {
    const { a, dir2 } = await comFalso()
    let cookie = ''
    const chama = async (m: string, p: string, corpo?: unknown) => {
      const r = await a.app.request(p, {
        method: m,
        headers: { 'content-type': 'application/json', cookie },
        ...(corpo ? { body: JSON.stringify(corpo) } : {}),
      })
      const sc = r.headers.get('set-cookie')
      if (sc) cookie = sc.split(';')[0] ?? ''
      return { status: r.status, dados: (await r.json().catch(() => null)) as Json }
    }
    const cad = await chama('POST', '/api/account/signup', {
      nome: 'Ana',
      email: 'ana@locais.test',
      senha: 'senha-bem-longa-1',
    })
    expect(cad.status).toBeLessThan(300)
    const slug = cad.dados.workspaces[0].id
    const l = await chama('GET', `/api/w/${slug}/ai-accounts/local`)
    expect(l.status).toBe(200)
    expect(l.dados.runtimes).toHaveLength(1)
    expect(l.dados.runtimes[0].nome).toBe('Ollama')
    const t = await chama('POST', `/api/w/${slug}/ai-accounts/local/test`, {
      base: 'http://127.0.0.1:11434/v1',
      modelo: 'llama3.1:8b',
    })
    expect(t.dados.capacidade).toBe('bom_com_ferramentas')
    const fora = await chama('POST', `/api/w/${slug}/ai-accounts/local/test`, {
      base: 'http://10.0.0.5:11434/v1',
      modelo: 'x',
    })
    expect(fora.status).toBe(400)
    a.encerra()
    rmSync(dir2, { recursive: true, force: true })
  })
})

describe('old accounts with an internal address (#1019)', () => {
  const u = pessoa()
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
  const salva = (apelido: string, enderecoBase: string) =>
    banco.createAiAccount({
      workspaceId: wsId,
      provedor: 'openai',
      apelido,
      email: '',
      plano: '',
      ultimos4: '',
      criadoPor: null,
      enderecoBase,
    })

  test('on startup, an account with an internal address stops with a reason and leaves a trail; the public one stays active', () => {
    const interna = salva('Interna', 'https://10.0.0.5/v1')
    const metadados = salva('Metadados', 'https://169.254.169.254/v1')
    const publica = salva('Publica', 'https://openrouter.ai/api/v1')
    app.confereContasIaAntigas()
    expect(banco.aiAccount(interna.id)?.estado).toBe('invalid')
    expect(banco.aiAccount(interna.id)?.motivo).toContain('internal network')
    expect(banco.aiAccount(metadados.id)?.estado).toBe('invalid')
    expect(banco.aiAccount(publica.id)?.estado).toBe('active')
    const rastro = banco.events(wsId, 50, { tipo: 'conta_ia.endereco_recusado' })
    expect(rastro).toHaveLength(2)
    // rodar de novo não duplica o rastro
    app.confereContasIaAntigas()
    expect(banco.events(wsId, 50, { tipo: 'conta_ia.endereco_recusado' })).toHaveLength(2)
  })

  test('the list also checks, and reactivating with the refused address gives 409 with the reason', async () => {
    const c = salva('Local', 'https://192.168.0.9/v1')
    const lista = await u('GET', `/api/w/${wsId}/ai-accounts`)
    const v = lista.dados.find((x: Json) => x.id === c.id)
    expect(v.estado).toBe('invalid')
    expect(v.motivo).toContain('internal network')
    const r = await u('PATCH', `/api/w/${wsId}/ai-accounts/${c.id}`, { estado: 'ativa' })
    expect(r.status).toBe(409)
    expect(r.dados.erro ?? r.texto).toContain('rede interna')
  })

  test('account stopped for another reason and local account are not touched', async () => {
    const outra = salva('Sem acesso', 'https://10.1.1.1/v1')
    banco.updateAiAccount(outra.id, { estado: 'invalid', motivo: 'A chave foi recusada.' })
    const local = banco.createAiAccount({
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
    expect(banco.aiAccount(outra.id)?.motivo).toBe('A chave foi recusada.')
    expect(banco.aiAccount(local.id)?.estado).toBe('active')
  })
})
