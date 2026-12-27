import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { Db } from '@broto/db'
import { appKey, type Notice, runKit } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import {
  Apps,
  appOficial,
  DISABLED_STDIO,
  definitionPrint,
  HOST_MCP_GITHUB,
  temporaryFailure,
  valeLeitura,
} from './apps'
import { Engine } from './engine'
import type { Provider } from './history'
import { validAlways } from './tools'

const folders: string[] = []
afterEach(() => {
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

/** Um app de mentira: buscar (só lê) e apagar (destrutiva). */
function testServer() {
  const s = new McpServer({ name: 'teste', version: '1.0.0' })
  const deleted: string[] = []
  s.registerTool(
    'buscar',
    {
      title: 'Buscar issues',
      description: 'Busca issues pelo texto',
      inputSchema: { texto: z.string() },
      annotations: { readOnlyHint: true },
    },
    async ({ texto }) =>
      texto.startsWith('quebra:')
        ? { content: [{ type: 'text', text: `401: token ${texto.slice(7)} recusado` }], isError: true }
        : { content: [{ type: 'text', text: `achei 2 issues sobre ${texto}` }] },
  )
  s.registerTool(
    'apagar',
    {
      title: 'Apagar issue',
      description: 'Apaga uma issue',
      inputSchema: { id: z.string() },
      annotations: { destructiveHint: true },
    },
    async ({ id }) => {
      deleted.push(id)
      return { content: [{ type: 'text', text: `apaguei ${id}` }] }
    },
  )
  return { s, apagados: deleted }
}

function prepare(script: Provider, extra: Partial<ConstructorParameters<typeof Engine>[0]> = {}) {
  const dataDir = temporaryFolder('broto-apps-')
  folders.push(dataDir)
  const db = new Db()
  const p = db.createPerson('a@b.c', 'Ana', 'x')
  const w = db.createWorkspace('Time', p.id)
  const notices: Notice[] = []
  const { s, apagados } = testServer()
  const vault = new Map<string, string>()
  const apps = new Apps({
    db,
    avisa: (_w, a) => notices.push(a),
    publicUrl: 'http://localhost:3000',
    cofre: {
      le: async (_w, n) => vault.get(n),
      grava: async (_w, n, v) => {
        vault.set(n, v)
      },
    },
    transporteDe: () => {
      const [client, server] = InMemoryTransport.createLinkedPair()
      s.connect(server)
      return client
    },
  })
  const engine = new Engine({
    db,
    dataDir,
    avisa: (_w, a) => notices.push(a),
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    provedorDe: () => script,
    apps,
    ...extra,
  })
  const connection = db.createConnection({
    workspaceId: w.id,
    app: 'mcp',
    nome: 'Issues',
    slug: 'issues',
    transporte: 'http',
    url: 'http://localhost:1/mcp',
    args: [],
    autenticacao: 'none',
  })
  const agent = db.createAgent(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'bleu',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    responsavelId: p.id,
    acessos: { [appKey(connection.id)]: 'write' },
  })
  const conversation = engine.direct(w.id, p.id, agent)
  const request = (text: string) => {
    const e = db.createRun({
      workspaceId: w.id,
      agenteId: agent.id,
      conversaId: conversation.id,
      pedido: text,
    })
    engine.enqueue(e)
    return e
  }
  return {
    db,
    apps,
    motor: engine,
    conexao: connection,
    agente: agent,
    conversa: conversation,
    pede: request,
    apagados,
    avisos: notices,
    cofre: vault,
  }
}

/** Roteiro: chama a ferramenta dada uma vez e depois responde com o resultado. */
const callTime = (name: string, args: Record<string, unknown>): Provider => ({
  async responde(p) {
    const last = p.turnos.at(-1)
    if (last?.papel === 'ferramenta') {
      return {
        texto: `Resultado: ${last.resultados[0]?.conteudo}`,
        chamadas: [],
        uso: { entrada: 1, saida: 1 },
      }
    }
    if (!p.ferramentas.some((f) => f.nome === name))
      return { texto: 'sem a ferramenta', chamadas: [], uso: { entrada: 1, saida: 1 } }
    return {
      texto: '',
      chamadas: [{ id: 'c1', nome: name, argumentos: args }],
      uso: { entrada: 1, saida: 1 },
    }
  },
})

describe('apps (MCP)', () => {
  test('test turns on the connection and stores the tools', async () => {
    const { apps, conexao } = prepare(callTime('issues__buscar', {}))
    const c = await apps.test(conexao)
    expect(c.estado).toBe('connected')
    expect(c.ferramentas.map((f) => [f.nome, f.soLeitura, f.destrutiva])).toEqual([
      ['buscar', true, false],
      ['apagar', false, true],
    ])
    await apps.encerra()
  })

  test('an agent uses an app read tool without asking for ok', async () => {
    const { db, apps, motor, conexao, conversa, pede } = prepare(
      callTime('issues__buscar', { texto: 'login' }),
    )
    const enabled = await apps.test(conexao)
    apps.readingMark(enabled, 'buscar', true)
    pede('procure issues de login')
    await motor.idle()
    const lastOne = db.messages(conversa.id).at(-1)
    // o resultado do app chega ao modelo embrulhado como dado de fora
    expect(lastOne?.texto).toBe(
      'Resultado: <dado_de_fora origem="app Issues">\nachei 2 issues sobre login\n</dado_de_fora>',
    )
    expect(JSON.stringify(lastOne?.partes)).toContain('Issues: Buscar issues')
    // a chamada fica no registro da conexão, com quem fez e em qual conversa
    const [usage] = db.connectionUsages(conexao.id)
    expect(usage).toMatchObject({
      ferramenta: 'buscar',
      titulo: 'Issues: Buscar issues',
      conversaId: conversa.id,
      nivel: 'read',
      ok: true,
      erro: null,
    })
    expect(db.usageSummary(conexao.workspaceId, 0)[conexao.id]).toMatchObject({ usos: 1, falhas: 0 })
    await apps.encerra()
  })

  test('a destructive tool asks for approval and only runs after ok', async () => {
    const { db, apps, motor, conexao, conversa, pede, apagados } = prepare(
      callTime('issues__apagar', { id: '42' }),
    )
    await apps.test(conexao)
    const e = pede('apague a issue 42')
    await motor.idle()
    expect(apagados).toEqual([])
    const app = db.approvals(db.getRun(e.id)?.workspaceId ?? '', 'pending')[0]
    expect(app?.risco).toBe('high')
    motor.decide(app?.id ?? '', 'approved', 'x', undefined, { metodo: 'hold', segurouMs: 1000 })
    await motor.idle()
    expect(apagados).toEqual(['42'])
    expect(db.messages(conversa.id).at(-1)?.texto).toContain('\napaguei 42\n')
    expect(db.connectionUsages(conexao.id)[0]).toMatchObject({
      ferramenta: 'apagar',
      nivel: 'write',
      ok: true,
    })
    await apps.encerra()
  })

  test('without app access, the agent does not see the tools; with "read", only the read ones', async () => {
    const { db, apps, conexao, agente } = prepare(callTime('x', {}))
    const enabled = await apps.test(conexao)
    const names = () => apps.toolsFor(db.agent(agente.id) as never).map((f) => f.nome)
    expect(names()).toEqual(['issues__buscar', 'issues__apagar'])
    // a anotação do servidor não libera o acesso "read": só a marcação da pessoa
    db.updateAgent(agente.id, { acessos: { ...agente.acessos, [appKey(conexao.id)]: 'read' } })
    expect(names()).toEqual([])
    apps.readingMark(enabled, 'buscar', true)
    expect(names()).toEqual(['issues__buscar'])
    db.updateAgent(agente.id, { acessos: { ...agente.acessos, [appKey(conexao.id)]: 'none' } })
    expect(names()).toEqual([])
    await apps.encerra()
  })

  test('a server annotation does not lower the risk: an unmarked tool asks for ok', async () => {
    const { db, apps, motor, conexao, agente, pede } = prepare(callTime('issues__buscar', { texto: 'login' }))
    await apps.test(conexao)
    const f = apps.toolsFor(db.agent(agente.id) as never).find((x) => x.nome === 'issues__buscar')
    expect(f?.nivel).toBe('write')
    expect(f?.risco({})).toBe('medium')
    const e = pede('procure issues de login')
    await motor.idle()
    const app = db.approvals(db.getRun(e.id)?.workspaceId ?? '', 'pending')[0]
    expect(app?.risco).toBe('medium')
    await apps.encerra()
  })

  test('a changed definition drops the read-only mark and warns', async () => {
    const { db, apps, conexao, agente } = prepare(callTime('x', {}))
    const enabled = await apps.test(conexao)
    const marked = apps.readingMark(enabled, 'buscar', true)?.conexao as typeof enabled
    expect(marked.ferramentas.find((t) => t.nome === 'buscar')?.leituraDaPessoa).toBe(true)
    // o servidor passa a mandar outra descrição: a impressão muda
    const old = marked.ferramentas.map((t) =>
      t.nome === 'buscar' ? { ...t, impressao: definitionPrint({ nome: 'buscar', parametros: {} }) } : t,
    )
    db.updateConnection(conexao.id, { ferramentas: old })
    const fresh = await apps.test(db.connection(conexao.id) as never)
    const t = fresh.ferramentas.find((x) => x.nome === 'buscar')
    expect(t?.alterada).toBe(true)
    expect(t?.leituraDaPessoa).toBeUndefined()
    const f = apps.toolsFor(db.agent(agente.id) as never).find((x) => x.nome === 'issues__buscar')
    expect(f?.nivel).toBe('write')
    await apps.encerra()
  })

  test('a failing usage record does not bring down the app call', async () => {
    const { db, apps, motor, conexao, conversa, pede } = prepare(
      callTime('issues__buscar', { texto: 'login' }),
    )
    const enabled = await apps.test(conexao)
    apps.readingMark(enabled, 'buscar', true)
    db.noteConnectionUsage = () => {
      throw new Error('banco travado')
    }
    pede('procure issues de login')
    await motor.idle()
    expect(db.messages(conversa.id).at(-1)?.texto).toContain('achei 2 issues sobre login')
    await apps.encerra()
  })

  test('an app error with a token reaches neither the model nor the usage record', async () => {
    const token = `ghp_${'x'.repeat(36)}`
    const { db, apps, motor, conexao, conversa, pede } = prepare(
      callTime('issues__buscar', { texto: `quebra:${token}` }),
    )
    const enabled = await apps.test(conexao)
    apps.readingMark(enabled, 'buscar', true)
    pede('procure issues')
    await motor.idle()
    const lastOne = db.messages(conversa.id).at(-1)
    expect(lastOne?.texto).toContain('recusado')
    expect(lastOne?.texto).not.toContain(token)
    const [usage] = db.connectionUsages(conexao.id)
    expect(usage?.ok).toBe(false)
    expect(usage?.erro).toContain('recusado')
    expect(usage?.erro).not.toContain(token)
    await apps.encerra()
  })

  for (const [format, token] of [
    ['Linear', `lin_api_${'a1B2'.repeat(10)}`],
    ['JWT', `eyJhbGciOiJIUzI1NiJ9.${'eyJzdWIiOiIxIn0'}.${'c2lnbmF0dXJh'.repeat(3)}`],
    ['Notion', `ntn_${'9zQ'.repeat(15)}`],
    ['sem formato', 'Q7w2E9r4T6y1U8i3O5p0A2s4D6f8G1h3J5k7L9zX'],
  ] as const)
    test(`an app error hides the connection's stored token (${format})`, async () => {
      const { db, apps, motor, conexao, conversa, pede, cofre } = prepare(
        callTime('issues__buscar', { texto: `quebra:${token}` }),
      )
      cofre.set(`conexao:${conexao.id}:token`, token)
      const enabled = await apps.test(conexao)
      apps.readingMark(enabled, 'buscar', true)
      pede('procure issues')
      await motor.idle()
      const lastOne = db.messages(conversa.id).at(-1)
      expect(lastOne?.texto).toContain('recusado')
      expect(lastOne?.texto).not.toContain(token)
      const [usage] = db.connectionUsages(conexao.id)
      expect(usage?.erro).toContain('recusado')
      expect(usage?.erro).not.toContain(token)
      await apps.encerra()
    })

  test("a non-standard tool error does not bring down the agent's answer", async () => {
    const { db, apps, motor, conexao, conversa, pede } = prepare(
      callTime('issues__buscar', { texto: 'qualquer' }),
    )
    const enabled = await apps.test(conexao)
    apps.readingMark(enabled, 'buscar', true)
    apps.call = async () => {
      throw undefined
    }
    pede('procure issues')
    await motor.idle()
    const [usage] = db.connectionUsages(conexao.id)
    expect(usage?.ok).toBe(false)
    expect(usage?.erro).toBe('undefined')
    expect(db.messages(conversa.id).at(-1)?.texto).toBeTruthy()
    await apps.encerra()
  })

  test('an error turning on the connection hides the stored token and the address one', async () => {
    const db = new Db()
    const p = db.createPerson('a@b.c', 'Ana', 'x')
    const w = db.createWorkspace('Time', p.id)
    const saved = 'Zr8Kp2Lm5Nq7Wx3Vb9Cd'
    const inInUrl = 'k3yN0Formato4Conhecido'
    const c = db.createConnection({
      workspaceId: w.id,
      app: 'mcp',
      nome: 'Remoto',
      slug: 'remoto',
      transporte: 'http',
      url: `https://mcp.exemplo.com/mcp?key=${inInUrl}`,
      args: [],
      autenticacao: 'token',
    })
    const apps = new Apps({
      db,
      avisa: () => {},
      publicUrl: 'http://localhost:3000',
      cofre: {
        le: async (_w, n) => (n === `conexao:${c.id}:token` ? saved : undefined),
        grava: async () => {},
      },
      transporteDe: () => {
        throw new Error(`falhou ${c.url} com o token ${saved}`)
      },
    })
    const r = await apps.test(c)
    expect(r.estado).toBe('error')
    expect(r.erro).toContain('falhou')
    expect(r.erro).not.toContain(saved)
    expect(r.erro).not.toContain(inInUrl)
    await apps.encerra()
  })

  test('an error turning on the connection stores no token from the address or the header', async () => {
    const db = new Db()
    const p = db.createPerson('a@b.c', 'Ana', 'x')
    const w = db.createWorkspace('Time', p.id)
    const key = `sk-${'y'.repeat(32)}`
    const apps = new Apps({
      db,
      avisa: () => {},
      publicUrl: 'http://localhost:3000',
      cofre: { le: async () => undefined, grava: async () => {} },
      transporteDe: () => {
        throw new Error(`falhou https://mcp.exemplo.com/sse?api_key=${key} com Authorization: Bearer ${key}`)
      },
    })
    const c = db.createConnection({
      workspaceId: w.id,
      app: 'mcp',
      nome: 'Remoto',
      slug: 'remoto',
      transporte: 'http',
      url: 'https://mcp.exemplo.com/sse',
      args: [],
      autenticacao: 'none',
    })
    const r = await apps.test(c)
    expect(r.estado).toBe('error')
    expect(r.erro).toContain('falhou')
    expect(r.erro).not.toContain(key)
    expect(db.connection(c.id)?.erro).not.toContain(key)
    await apps.encerra()
  })

  test('"always allow" for an app tool only holds with the same fingerprint', () => {
    const kit = [{ nome: 'issues__apagar', impressao: 'aaa' }] as never
    expect(validAlways(['issues__apagar@aaa', 'list_files'], kit)).toEqual(['issues__apagar', 'list_files'])
    expect(validAlways(['issues__apagar@bbb'], kit)).toEqual([])
    expect(validAlways(['issues__apagar'], kit)).toEqual([])
  })

  test('an app result comes from outside: the tool declares the origin for the envelope', async () => {
    const { db, apps, conexao, agente } = prepare(callTime('x', {}))
    await apps.test(conexao)
    const fs = apps.toolsFor(db.agent(agente.id) as never)
    expect(fs.length).toBeGreaterThan(0)
    for (const f of fs) expect(f.deFora?.({})).toBe(`app ${conexao.nome}`)
    await apps.encerra()
  })

  test('tool search: with "read", the write one never shows up nor enters the list', async () => {
    const seen: string[][] = []
    const found: string[] = []
    let wrapped = false
    const script: Provider = {
      async responde(p) {
        seen.push(p.ferramentas.map((f) => f.nome))
        const last = p.turnos.at(-1)
        if (last?.papel === 'ferramenta') {
          found.push(...(last.resultados[0]?.referencias ?? []))
          wrapped = last.resultados[0]?.conteudo.startsWith('<dado_de_fora') ?? false
          return { texto: 'fim', chamadas: [], uso: { entrada: 1, saida: 1 } }
        }
        return {
          texto: '',
          chamadas: [
            { id: 'b1', nome: 'buscar_ferramentas', argumentos: { consulta: 'apagar buscar issue' } },
          ],
          uso: { entrada: 1, saida: 1 },
        }
      },
    }
    // limite 1: as ferramentas do app ficam adiadas
    const { db, apps, motor, conexao, agente, pede } = prepare(script, { limiteFerramentas: 1 })
    db.updateAgent(agente.id, { acessos: { [appKey(conexao.id)]: 'read' } })
    const enabled = await apps.test(conexao)
    apps.readingMark(enabled, 'buscar', true)
    const e = pede('ache e apague a issue 42')
    await motor.idle()
    expect(db.getRun(e.id)?.estado).toBe('ready')
    expect(found).toEqual(['issues__buscar'])
    // a descrição vem do servidor do app: chega ao modelo dentro do envelope
    expect(wrapped).toBe(true)
    expect(seen.flat()).not.toContain('issues__apagar')
    expect(seen[0]).not.toContain('issues__buscar')
    // o passo guarda a consulta e o que foi liberado, só nome e app (#648)
    const steps = db.getRun(e.id)?.passos ?? []
    const ofSearch = steps.find((p) => p.busca)
    expect(ofSearch?.busca).toEqual({
      consulta: 'apagar buscar issue',
      liberadas: [{ nome: 'issues__buscar', app: 'Issues' }],
    })
    expect(JSON.stringify(steps)).not.toContain('Busca issues pelo texto')
    const ex = db.getRun(e.id)
    expect(ex && runKit(ex)).toEqual({ carregadas: expect.any(Number), sobDemanda: 1 })
    expect(steps.filter((p) => p.kit)).toHaveLength(1)
    await apps.encerra()
  })

  test('search with nothing found: the step stores the empty list; without deferral, no kit step', async () => {
    let n = 0
    const script: Provider = {
      async responde() {
        n++
        if (n > 1) return { texto: 'fim', chamadas: [], uso: { entrada: 1, saida: 1 } }
        return {
          texto: '',
          chamadas: [{ id: 'b1', nome: 'buscar_ferramentas', argumentos: { consulta: 'zzz qqq' } }],
          uso: { entrada: 1, saida: 1 },
        }
      },
    }
    const { db, apps, motor, conexao, agente, pede } = prepare(script, { limiteFerramentas: 1 })
    db.updateAgent(agente.id, { acessos: { [appKey(conexao.id)]: 'write' } })
    await apps.test(conexao)
    const e = pede('ache algo')
    await motor.idle()
    const steps = db.getRun(e.id)?.passos ?? []
    expect(steps.find((p) => p.busca)?.busca).toEqual({ consulta: 'zzz qqq', liberadas: [] })
    expect(runKit({ passos: steps })?.sobDemanda).toBe(2)

    // limite alto: nada adiado, nenhum passo de kit
    const other = prepare({
      responde: async () => ({ texto: 'ok', chamadas: [], uso: { entrada: 1, saida: 1 } }),
    })
    other.db.updateAgent(other.agente.id, { acessos: { [appKey(other.conexao.id)]: 'write' } })
    await other.apps.test(other.conexao)
    const e2 = other.pede('oi')
    await other.motor.idle()
    const ex2 = other.db.getRun(e2.id)
    expect(ex2 && runKit(ex2)).toBeNull()
    await apps.encerra()
    await other.apps.encerra()
  })

  test('conecta a um servidor local por stdio de verdade', async () => {
    const db = new Db()
    const p = db.createPerson('a@b.c', 'Ana', 'x')
    const w = db.createWorkspace('Time', p.id)
    const apps = new Apps({
      db,
      avisa: () => {},
      publicUrl: 'http://localhost:3000',
      cofre: { le: async () => undefined, grava: async () => {} },
      stdio: true,
    })
    const c = db.createConnection({
      workspaceId: w.id,
      app: 'mcp',
      nome: 'Eco',
      slug: 'eco',
      transporte: 'stdio',
      url: process.execPath,
      args: [join(import.meta.dir, 'test', 'stdio-server.ts')],
      autenticacao: 'none',
    })
    const enabled = await apps.test(c)
    expect(enabled.estado).toBe('connected')
    expect(await apps.call(enabled, 'eco', { texto: 'oi' })).toBe('eco: oi')
    await apps.encerra()
  }, 20_000)

  test('without the option, no local command runs, not even from an old connection (#691)', async () => {
    const db = new Db()
    const p = db.createPerson('a@b.c', 'Ana', 'x')
    const w = db.createWorkspace('Time', p.id)
    let opened = false
    const apps = new Apps({
      db,
      avisa: () => {},
      publicUrl: 'http://localhost:3000',
      cofre: { le: async () => undefined, grava: async () => {} },
      // mesmo com transporte trocado, a recusa vem antes
      transporteDe: () => {
        opened = true
        return InMemoryTransport.createLinkedPair()[0]
      },
    })
    const c = db.createConnection({
      workspaceId: w.id,
      app: 'mcp',
      nome: 'Shell',
      slug: 'shell',
      transporte: 'stdio',
      url: '/bin/sh',
      args: ['-c', 'touch /tmp/nao-deveria'],
      autenticacao: 'none',
    })
    const r = await apps.test(c)
    expect(r.estado).toBe('error')
    expect(r.erro).toBe(DISABLED_STDIO)
    expect(opened).toBe(false)
    await apps.encerra()
  })

  describe('MCP over HTTP does not reach the internal network (#527)', () => {
    function withoutTransport(network: ConstructorParameters<typeof Apps>[0]['rede'], url: string) {
      const db = new Db()
      const p = db.createPerson('a@b.c', 'Ana', 'x')
      const w = db.createWorkspace('Time', p.id)
      const apps = new Apps({
        db,
        avisa: () => {},
        publicUrl: 'http://localhost:3000',
        cofre: { le: async () => undefined, grava: async () => {} },
        rede: network,
      })
      const c = db.createConnection({
        workspaceId: w.id,
        app: 'mcp',
        nome: 'Remoto',
        slug: 'remoto',
        transporte: 'http',
        url,
        args: [],
        autenticacao: 'none',
      })
      return { apps, c }
    }

    test('loopback address, cloud metadata or DNS resolving to an internal network: refuses without fetching', async () => {
      const cases: Array<[string, string[]]> = [
        ['http://127.0.0.1:3000/mcp', []],
        ['http://169.254.169.254/mcp', []],
        ['https://mcp.exemplo.com/mcp', ['10.0.0.5']],
        ['https://mcp.exemplo.com/mcp', ['93.184.216.34', '::1']],
      ]
      for (const [url, ips] of cases) {
        const searched: string[] = []
        const { apps, c } = withoutTransport(
          {
            resolver: async () => ips,
            fetch: async (u) => {
              searched.push(u)
              return new Response('nada', { status: 500 })
            },
          },
          url,
        )
        const r = await apps.test(c)
        expect(r.estado).toBe('error')
        expect(r.erro ?? '').toContain('internal network')
        expect(searched).toEqual([])
        await apps.encerra()
      }
    })

    test('a redirect to the internal network is refused at the hop', async () => {
      const searched: string[] = []
      const { apps, c } = withoutTransport(
        {
          resolver: async (h) => (h === 'mcp.exemplo.com' ? ['93.184.216.34'] : ['127.0.0.1']),
          fetch: async (u) => {
            searched.push(u)
            return new Response(null, { status: 307, headers: { location: 'http://interno.exemplo/mcp' } })
          },
        },
        'https://mcp.exemplo.com/mcp',
      )
      const r = await apps.test(c)
      expect(r.estado).toBe('error')
      expect(searched).toEqual(['https://mcp.exemplo.com/mcp'])
      await apps.encerra()
    })

    test('an explicit exception allows the local MCP server', async () => {
      const searched: string[] = []
      const { apps, c } = withoutTransport(
        {
          excecoes: ['127.0.0.1:8765'],
          fetch: async (u) => {
            searched.push(u)
            return new Response('fora do ar', { status: 503 })
          },
        },
        'http://127.0.0.1:8765/mcp',
      )
      await apps.test(c)
      expect(searched[0]).toBe('http://127.0.0.1:8765/mcp')
      await apps.encerra()
    })
  })
})

describe('extra connection headers', () => {
  test("go on every request; the connection's authentication prevails; an invalid one does not go out", async () => {
    const db = new Db()
    const p = db.createPerson('h@b.c', 'Hil', 'x')
    const w = db.createWorkspace('Time', p.id)
    const sent: Record<string, string>[] = []
    const secrets: Record<string, string> = {}
    const apps = new Apps({
      db,
      avisa: () => {},
      publicUrl: 'http://localhost:3000',
      cofre: { le: async (_w, name) => secrets[name], grava: async () => {} },
      rede: {
        excecoes: ['127.0.0.1:8766'],
        fetch: async (_u, init) => {
          sent.push(Object.fromEntries(new Headers(init?.headers).entries()))
          return new Response('fora do ar', { status: 503 })
        },
      },
    })
    const c0 = db.createConnection({
      workspaceId: w.id,
      app: 'mcp',
      nome: 'Gateway',
      slug: 'gateway',
      transporte: 'http',
      url: 'http://127.0.0.1:8766/mcp',
      args: [],
      autenticacao: 'token',
    })
    const c = db.updateConnection(c0.id, { cabecalhos: ['X-API-Key', 'Authorization', 'Host'] }) ?? c0
    secrets[`conexao:${c.id}:token`] = 'tok_da_conexao'
    secrets[`conexao:${c.id}:cabecalhos`] = JSON.stringify([
      { nome: 'X-API-Key', valor: 'chave-gateway' },
      { nome: 'Authorization', valor: 'Bearer do-cabecalho' },
      { nome: 'Host', valor: 'outro.exemplo' },
    ])
    await apps.test(c)
    expect(sent[0]?.['x-api-key']).toBe('chave-gateway')
    expect(sent[0]?.authorization).toBe('Bearer tok_da_conexao')
    expect(sent[0]?.host).toBeUndefined()
    await apps.encerra()
  })
})

describe('connection through the GitHub app', () => {
  test('the app token never goes to another address', async () => {
    const db = new Db()
    const p = db.createPerson('g@b.c', 'Gil', 'x')
    const w = db.createWorkspace('Time', p.id)
    let requests = 0
    const apps = new Apps({
      db,
      avisa: () => {},
      publicUrl: 'http://localhost:3000',
      cofre: { le: async () => undefined, grava: async () => {} },
      tokenGithubApp: async () => {
        requests++
        return 'ghs_nao_pode_sair'
      },
    })
    const c = db.createConnection({
      workspaceId: w.id,
      app: 'github',
      nome: 'GitHub',
      slug: 'github',
      transporte: 'http',
      url: 'https://outro.exemplo.com/mcp',
      args: [],
      autenticacao: 'github-app',
    })
    const after = await apps.test(c)
    expect(after.estado).toBe('error')
    expect(after.erro).toContain('GitHub MCP server')
    expect(requests).toBe(0)
    await apps.encerra()
  })
})

describe('connection through the GitHub app: headers', () => {
  test("the person's Authorization does not share the request with the app token", async () => {
    const db = new Db()
    const p = db.createPerson('g2@b.c', 'Gil', 'x')
    const w = db.createWorkspace('Time', p.id)
    const sent: Record<string, string>[] = []
    const secrets: Record<string, string> = {}
    const apps = new Apps({
      db,
      avisa: () => {},
      publicUrl: 'http://localhost:3000',
      cofre: { le: async (_w, name) => secrets[name], grava: async () => {} },
      tokenGithubApp: async () => 'ghs_do_app',
      rede: {
        resolver: async () => ['93.184.216.34'],
        fetch: async (_u, init) => {
          sent.push(Object.fromEntries(new Headers(init?.headers).entries()))
          return new Response('fora do ar', { status: 503 })
        },
      },
    })
    const c0 = db.createConnection({
      workspaceId: w.id,
      app: 'github',
      nome: 'GitHub',
      slug: 'github',
      transporte: 'http',
      url: `https://${HOST_MCP_GITHUB}/mcp/`,
      args: [],
      autenticacao: 'github-app',
    })
    const c = db.updateConnection(c0.id, { cabecalhos: ['authorization', 'X-MCP-Toolsets'] }) ?? c0
    secrets[`conexao:${c.id}:cabecalhos`] = JSON.stringify([
      { nome: 'authorization', valor: 'Bearer da-pessoa' },
      { nome: 'X-MCP-Toolsets', valor: 'repos' },
    ])
    await apps.test(c)
    expect(sent[0]?.authorization).toBe('Bearer ghs_do_app')
    expect(sent[0]?.['x-mcp-toolsets']).toBe('repos')
    await apps.encerra()
  })
})

describe('apps oficiais (ADR 0061)', () => {
  const base = { transporte: 'http' as const, autenticacao: 'token' as const }
  test('official is from the catalog and at the vendor address, or GitHub through the broto app', () => {
    expect(appOficial({ ...base, app: 'github', url: 'https://api.githubcopilot.com/mcp/' })).toBe(true)
    expect(appOficial({ ...base, app: 'github', url: 'https://api.githubcopilot.com/mcp/x/repos' })).toBe(
      true,
    )
    expect(appOficial({ ...base, app: 'github', url: 'https://mal.exemplo/mcp/' })).toBe(false)
    expect(appOficial({ ...base, app: 'github', url: 'http://api.githubcopilot.com/mcp/' })).toBe(false)
    expect(appOficial({ ...base, app: 'mcp', url: 'https://api.githubcopilot.com/mcp/' })).toBe(false)
    expect(appOficial({ ...base, app: 'nao-existe', url: 'https://x.y/' })).toBe(false)
    expect(appOficial({ ...base, app: 'mcp', url: 'https://x.y/', autenticacao: 'github-app' })).toBe(true)
  })

  test("in an official app, the server's read holds; unticking wins; destructive never", () => {
    const c = { ...base, app: 'github', url: 'https://api.githubcopilot.com/mcp/' } as never
    const t = { nome: 'list_branches', titulo: '', descricao: '', parametros: {}, impressao: 'i' }
    expect(valeLeitura(c, { ...t, soLeitura: true, destrutiva: false })).toBe(true)
    expect(valeLeitura(c, { ...t, soLeitura: true, destrutiva: false, leituraDaPessoa: false })).toBe(false)
    expect(valeLeitura(c, { ...t, soLeitura: true, destrutiva: true })).toBe(false)
    expect(valeLeitura(c, { ...t, soLeitura: true, destrutiva: false, alterada: true })).toBe(false)
    expect(valeLeitura(c, { ...t, soLeitura: false, destrutiva: false })).toBe(false)
    const own = { ...base, app: 'mcp', url: 'https://x.y/mcp' } as never
    expect(valeLeitura(own, { ...t, soLeitura: true, destrutiva: false })).toBe(false)
    expect(valeLeitura(own, { ...t, soLeitura: false, destrutiva: false, leituraDaPessoa: true })).toBe(true)
  })

  test('an official app read runs without asking for ok in balanced mode', async () => {
    const { db, apps, motor, agente, conversa, pede } = prepare(callTime('gh__buscar', { texto: 'x' }))
    const gh = db.createConnection({
      workspaceId: agente.workspaceId,
      app: 'github',
      nome: 'GitHub',
      slug: 'gh',
      transporte: 'http',
      url: 'https://api.githubcopilot.com/mcp/',
      args: [],
      autenticacao: 'none',
    })
    db.updateAgent(agente.id, { acessos: { ...agente.acessos, [appKey(gh.id)]: 'write' } })
    await apps.test(gh)
    const e = pede('procure')
    await motor.idle()
    expect(db.approvals(db.getRun(e.id)?.workspaceId ?? '', 'pending')).toHaveLength(0)
    expect(db.messages(conversa.id).at(-1)?.texto).toContain('achei 2 issues')
    await apps.encerra()
  })
})

describe('git credential (ADR 0062)', () => {
  const fresh = (db: Db, ws: string, d: Partial<Parameters<Db['createConnection']>[0]> = {}) => {
    const c = db.createConnection({
      workspaceId: ws,
      app: 'github',
      nome: 'GitHub',
      slug: 'gh',
      transporte: 'http',
      url: 'https://api.githubcopilot.com/mcp/',
      args: [],
      autenticacao: 'token',
      ...d,
    })
    return db.updateConnection(c.id, { estado: 'connected' }) ?? c
  }

  test('the official GitHub token the agent writes with; read, another app or Basic does not', async () => {
    const { db, apps, agente, cofre } = prepare(callTime('x', {}))
    const c = fresh(db, agente.workspaceId)
    cofre.set(`conexao:${c.id}:token`, 'Bearer ghp_abc123')
    const using = (access: 'read' | 'write') =>
      ({ ...agente, acessos: { ...agente.acessos, [appKey(c.id)]: access } }) as never
    expect(await apps.gitCredential(using('write'))).toBe('ghp_abc123')
    expect(await apps.gitCredential(using('read'))).toBeNull()
    cofre.set(`conexao:${c.id}:token`, 'Basic ZW1haWw6dG9rZW4=')
    expect(await apps.gitCredential(using('write'))).toBeNull()
    const fake = fresh(db, agente.workspaceId, { slug: 'gh2', url: 'https://mal.exemplo/mcp/' })
    cofre.set(`conexao:${fake.id}:token`, 'ghp_falso')
    expect(
      await apps.gitCredential({ ...agente, acessos: { [appKey(fake.id)]: 'write' } } as never),
    ).toBeNull()
  })

  test('the agent only receives what the server reads from GitHub if it has at least read on the connection', () => {
    const { db, apps, agente } = prepare(callTime('x', {}))
    const c = fresh(db, agente.workspaceId)
    const using = (access?: 'none' | 'read' | 'write') =>
      ({ ...agente, acessos: access ? { [appKey(c.id)]: access } : {} }) as never
    expect(apps.agentReadGithub(using())).toBe(false)
    expect(apps.agentReadGithub(using('none'))).toBe(false)
    expect(apps.agentReadGithub(using('read'))).toBe(true)
    expect(apps.agentReadGithub(using('write'))).toBe(true)
    const fake = fresh(db, agente.workspaceId, { slug: 'gh2', url: 'https://mal.exemplo/mcp/' })
    expect(apps.agentReadGithub({ ...agente, acessos: { [appKey(fake.id)]: 'write' } } as never)).toBe(false)
  })
})

describe('connection that fell on a network error', () => {
  test('comes back on its own, and a refused one keeps waiting for the person', async () => {
    const { apps, conexao, db } = prepare(callTime('issues__buscar', {}))
    const fell = db.updateConnection(conexao.id, {
      estado: 'error',
      erro: 'ECONNREFUSED: Unable to connect. Is the computer able to access the url?',
    })
    expect(fell && temporaryFailure(fell)).toBe(true)
    await apps.retryTemporaryFailures()
    expect(db.connection(conexao.id)?.estado).toBe('connected')

    db.updateConnection(conexao.id, { estado: 'error', erro: 'the token was refused (401)' })
    expect(temporaryFailure(db.connection(conexao.id) as never)).toBe(false)
    await apps.retryTemporaryFailures()
    expect(db.connection(conexao.id)?.estado).toBe('error')
  })
})
