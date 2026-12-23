import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { Banco } from '@broto/db'
import { type Aviso, chaveApp, kitDaExecucao } from '@broto/tipos'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import { Apps, appOficial, HOST_MCP_GITHUB, impressaoDaDefinicao, STDIO_DESLIGADO, valeLeitura } from './apps'
import { sempreValido } from './ferramentas'
import type { Provedor } from './historico'
import { Motor } from './motor'

const pastas: string[] = []
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
})

/** Um app de mentira: buscar (só lê) e apagar (destrutiva). */
function servidorDeTeste() {
  const s = new McpServer({ name: 'teste', version: '1.0.0' })
  const apagados: string[] = []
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
      apagados.push(id)
      return { content: [{ type: 'text', text: `apaguei ${id}` }] }
    },
  )
  return { s, apagados }
}

function prepara(roteiro: Provedor, extra: Partial<ConstructorParameters<typeof Motor>[0]> = {}) {
  const dataDir = pastaTemporaria('broto-apps-')
  pastas.push(dataDir)
  const db = new Banco()
  const p = db.criaPessoa('a@b.c', 'Ana', 'x')
  const w = db.criaWorkspace('Time', p.id)
  const avisos: Aviso[] = []
  const { s, apagados } = servidorDeTeste()
  const cofre = new Map<string, string>()
  const apps = new Apps({
    db,
    avisa: (_w, a) => avisos.push(a),
    publicUrl: 'http://localhost:3000',
    cofre: {
      le: async (_w, n) => cofre.get(n),
      grava: async (_w, n, v) => {
        cofre.set(n, v)
      },
    },
    transporteDe: () => {
      const [cliente, servidor] = InMemoryTransport.createLinkedPair()
      s.connect(servidor)
      return cliente
    },
  })
  const motor = new Motor({
    db,
    dataDir,
    avisa: (_w, a) => avisos.push(a),
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    provedorDe: () => roteiro,
    apps,
    ...extra,
  })
  const conexao = db.criaConexao({
    workspaceId: w.id,
    app: 'mcp',
    nome: 'Issues',
    slug: 'issues',
    transporte: 'http',
    url: 'http://localhost:1/mcp',
    args: [],
    autenticacao: 'none',
  })
  const agente = db.criaAgente(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'bleu',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    responsavelId: p.id,
    acessos: { [chaveApp(conexao.id)]: 'escrever' },
  })
  const conversa = motor.direta(w.id, p.id, agente)
  const pede = (texto: string) => {
    const e = db.criaExecucao({
      workspaceId: w.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      pedido: texto,
    })
    motor.enfileira(e)
    return e
  }
  return { db, apps, motor, conexao, agente, conversa, pede, apagados, avisos, cofre }
}

/** Roteiro: chama a ferramenta dada uma vez e depois responde com o resultado. */
const chamaUmaVez = (nome: string, args: Record<string, unknown>): Provedor => ({
  async responde(p) {
    const ultimo = p.turnos.at(-1)
    if (ultimo?.papel === 'ferramenta') {
      return {
        texto: `Resultado: ${ultimo.resultados[0]?.conteudo}`,
        chamadas: [],
        uso: { entrada: 1, saida: 1 },
      }
    }
    if (!p.ferramentas.some((f) => f.nome === nome))
      return { texto: 'sem a ferramenta', chamadas: [], uso: { entrada: 1, saida: 1 } }
    return { texto: '', chamadas: [{ id: 'c1', nome, argumentos: args }], uso: { entrada: 1, saida: 1 } }
  },
})

describe('apps (MCP)', () => {
  test('test turns on the connection and stores the tools', async () => {
    const { apps, conexao } = prepara(chamaUmaVez('issues__buscar', {}))
    const c = await apps.testa(conexao)
    expect(c.estado).toBe('connected')
    expect(c.ferramentas.map((f) => [f.nome, f.soLeitura, f.destrutiva])).toEqual([
      ['buscar', true, false],
      ['apagar', false, true],
    ])
    await apps.encerra()
  })

  test('an agent uses an app read tool without asking for ok', async () => {
    const { db, apps, motor, conexao, conversa, pede } = prepara(
      chamaUmaVez('issues__buscar', { texto: 'login' }),
    )
    const ligada = await apps.testa(conexao)
    apps.marcaLeitura(ligada, 'buscar', true)
    pede('procure issues de login')
    await motor.ocioso()
    const ultima = db.mensagens(conversa.id).at(-1)
    // o resultado do app chega ao modelo embrulhado como dado de fora
    expect(ultima?.texto).toBe(
      'Resultado: <dado_de_fora origem="app Issues">\nachei 2 issues sobre login\n</dado_de_fora>',
    )
    expect(JSON.stringify(ultima?.partes)).toContain('Issues: Buscar issues')
    // a chamada fica no registro da conexão, com quem fez e em qual conversa
    const [uso] = db.usosDaConexao(conexao.id)
    expect(uso).toMatchObject({
      ferramenta: 'buscar',
      titulo: 'Issues: Buscar issues',
      conversaId: conversa.id,
      nivel: 'ler',
      ok: true,
      erro: null,
    })
    expect(db.resumoDeUsos(conexao.workspaceId, 0)[conexao.id]).toMatchObject({ usos: 1, falhas: 0 })
    await apps.encerra()
  })

  test('a destructive tool asks for approval and only runs after ok', async () => {
    const { db, apps, motor, conexao, conversa, pede, apagados } = prepara(
      chamaUmaVez('issues__apagar', { id: '42' }),
    )
    await apps.testa(conexao)
    const e = pede('apague a issue 42')
    await motor.ocioso()
    expect(apagados).toEqual([])
    const ap = db.aprovacoes(db.execucao(e.id)?.workspaceId ?? '', 'pending')[0]
    expect(ap?.risco).toBe('high')
    motor.decide(ap?.id ?? '', 'approved', 'x', undefined, { metodo: 'hold', segurouMs: 1000 })
    await motor.ocioso()
    expect(apagados).toEqual(['42'])
    expect(db.mensagens(conversa.id).at(-1)?.texto).toContain('\napaguei 42\n')
    expect(db.usosDaConexao(conexao.id)[0]).toMatchObject({
      ferramenta: 'apagar',
      nivel: 'escrever',
      ok: true,
    })
    await apps.encerra()
  })

  test('without app access, the agent does not see the tools; with "read", only the read ones', async () => {
    const { db, apps, conexao, agente } = prepara(chamaUmaVez('x', {}))
    const ligada = await apps.testa(conexao)
    const nomes = () => apps.ferramentasPara(db.agente(agente.id) as never).map((f) => f.nome)
    expect(nomes()).toEqual(['issues__buscar', 'issues__apagar'])
    // a anotação do servidor não libera o acesso "ler": só a marcação da pessoa
    db.atualizaAgente(agente.id, { acessos: { ...agente.acessos, [chaveApp(conexao.id)]: 'ler' } })
    expect(nomes()).toEqual([])
    apps.marcaLeitura(ligada, 'buscar', true)
    expect(nomes()).toEqual(['issues__buscar'])
    db.atualizaAgente(agente.id, { acessos: { ...agente.acessos, [chaveApp(conexao.id)]: 'nenhum' } })
    expect(nomes()).toEqual([])
    await apps.encerra()
  })

  test('a server annotation does not lower the risk: an unmarked tool asks for ok', async () => {
    const { db, apps, motor, conexao, agente, pede } = prepara(
      chamaUmaVez('issues__buscar', { texto: 'login' }),
    )
    await apps.testa(conexao)
    const f = apps.ferramentasPara(db.agente(agente.id) as never).find((x) => x.nome === 'issues__buscar')
    expect(f?.nivel).toBe('escrever')
    expect(f?.risco({})).toBe('medium')
    const e = pede('procure issues de login')
    await motor.ocioso()
    const ap = db.aprovacoes(db.execucao(e.id)?.workspaceId ?? '', 'pending')[0]
    expect(ap?.risco).toBe('medium')
    await apps.encerra()
  })

  test('a changed definition drops the read-only mark and warns', async () => {
    const { db, apps, conexao, agente } = prepara(chamaUmaVez('x', {}))
    const ligada = await apps.testa(conexao)
    const marcada = apps.marcaLeitura(ligada, 'buscar', true)?.conexao as typeof ligada
    expect(marcada.ferramentas.find((t) => t.nome === 'buscar')?.leituraDaPessoa).toBe(true)
    // o servidor passa a mandar outra descrição: a impressão muda
    const antiga = marcada.ferramentas.map((t) =>
      t.nome === 'buscar' ? { ...t, impressao: impressaoDaDefinicao({ nome: 'buscar', parametros: {} }) } : t,
    )
    db.atualizaConexao(conexao.id, { ferramentas: antiga })
    const nova = await apps.testa(db.conexao(conexao.id) as never)
    const t = nova.ferramentas.find((x) => x.nome === 'buscar')
    expect(t?.alterada).toBe(true)
    expect(t?.leituraDaPessoa).toBeUndefined()
    const f = apps.ferramentasPara(db.agente(agente.id) as never).find((x) => x.nome === 'issues__buscar')
    expect(f?.nivel).toBe('escrever')
    await apps.encerra()
  })

  test('a failing usage record does not bring down the app call', async () => {
    const { db, apps, motor, conexao, conversa, pede } = prepara(
      chamaUmaVez('issues__buscar', { texto: 'login' }),
    )
    const ligada = await apps.testa(conexao)
    apps.marcaLeitura(ligada, 'buscar', true)
    db.anotaUsoDeConexao = () => {
      throw new Error('banco travado')
    }
    pede('procure issues de login')
    await motor.ocioso()
    expect(db.mensagens(conversa.id).at(-1)?.texto).toContain('achei 2 issues sobre login')
    await apps.encerra()
  })

  test('an app error with a token reaches neither the model nor the usage record', async () => {
    const token = `ghp_${'x'.repeat(36)}`
    const { db, apps, motor, conexao, conversa, pede } = prepara(
      chamaUmaVez('issues__buscar', { texto: `quebra:${token}` }),
    )
    const ligada = await apps.testa(conexao)
    apps.marcaLeitura(ligada, 'buscar', true)
    pede('procure issues')
    await motor.ocioso()
    const ultima = db.mensagens(conversa.id).at(-1)
    expect(ultima?.texto).toContain('recusado')
    expect(ultima?.texto).not.toContain(token)
    const [uso] = db.usosDaConexao(conexao.id)
    expect(uso?.ok).toBe(false)
    expect(uso?.erro).toContain('recusado')
    expect(uso?.erro).not.toContain(token)
    await apps.encerra()
  })

  for (const [formato, token] of [
    ['Linear', `lin_api_${'a1B2'.repeat(10)}`],
    ['JWT', `eyJhbGciOiJIUzI1NiJ9.${'eyJzdWIiOiIxIn0'}.${'c2lnbmF0dXJh'.repeat(3)}`],
    ['Notion', `ntn_${'9zQ'.repeat(15)}`],
    ['sem formato', 'Q7w2E9r4T6y1U8i3O5p0A2s4D6f8G1h3J5k7L9zX'],
  ] as const)
    test(`an app error hides the connection's stored token (${formato})`, async () => {
      const { db, apps, motor, conexao, conversa, pede, cofre } = prepara(
        chamaUmaVez('issues__buscar', { texto: `quebra:${token}` }),
      )
      cofre.set(`conexao:${conexao.id}:token`, token)
      const ligada = await apps.testa(conexao)
      apps.marcaLeitura(ligada, 'buscar', true)
      pede('procure issues')
      await motor.ocioso()
      const ultima = db.mensagens(conversa.id).at(-1)
      expect(ultima?.texto).toContain('recusado')
      expect(ultima?.texto).not.toContain(token)
      const [uso] = db.usosDaConexao(conexao.id)
      expect(uso?.erro).toContain('recusado')
      expect(uso?.erro).not.toContain(token)
      await apps.encerra()
    })

  test("a non-standard tool error does not bring down the agent's answer", async () => {
    const { db, apps, motor, conexao, conversa, pede } = prepara(
      chamaUmaVez('issues__buscar', { texto: 'qualquer' }),
    )
    const ligada = await apps.testa(conexao)
    apps.marcaLeitura(ligada, 'buscar', true)
    apps.chama = async () => {
      throw undefined
    }
    pede('procure issues')
    await motor.ocioso()
    const [uso] = db.usosDaConexao(conexao.id)
    expect(uso?.ok).toBe(false)
    expect(uso?.erro).toBe('undefined')
    expect(db.mensagens(conversa.id).at(-1)?.texto).toBeTruthy()
    await apps.encerra()
  })

  test('an error turning on the connection hides the stored token and the address one', async () => {
    const db = new Banco()
    const p = db.criaPessoa('a@b.c', 'Ana', 'x')
    const w = db.criaWorkspace('Time', p.id)
    const guardado = 'Zr8Kp2Lm5Nq7Wx3Vb9Cd'
    const naUrl = 'k3yN0Formato4Conhecido'
    const c = db.criaConexao({
      workspaceId: w.id,
      app: 'mcp',
      nome: 'Remoto',
      slug: 'remoto',
      transporte: 'http',
      url: `https://mcp.exemplo.com/mcp?key=${naUrl}`,
      args: [],
      autenticacao: 'token',
    })
    const apps = new Apps({
      db,
      avisa: () => {},
      publicUrl: 'http://localhost:3000',
      cofre: {
        le: async (_w, n) => (n === `conexao:${c.id}:token` ? guardado : undefined),
        grava: async () => {},
      },
      transporteDe: () => {
        throw new Error(`falhou ${c.url} com o token ${guardado}`)
      },
    })
    const r = await apps.testa(c)
    expect(r.estado).toBe('error')
    expect(r.erro).toContain('falhou')
    expect(r.erro).not.toContain(guardado)
    expect(r.erro).not.toContain(naUrl)
    await apps.encerra()
  })

  test('an error turning on the connection stores no token from the address or the header', async () => {
    const db = new Banco()
    const p = db.criaPessoa('a@b.c', 'Ana', 'x')
    const w = db.criaWorkspace('Time', p.id)
    const chave = `sk-${'y'.repeat(32)}`
    const apps = new Apps({
      db,
      avisa: () => {},
      publicUrl: 'http://localhost:3000',
      cofre: { le: async () => undefined, grava: async () => {} },
      transporteDe: () => {
        throw new Error(
          `falhou https://mcp.exemplo.com/sse?api_key=${chave} com Authorization: Bearer ${chave}`,
        )
      },
    })
    const c = db.criaConexao({
      workspaceId: w.id,
      app: 'mcp',
      nome: 'Remoto',
      slug: 'remoto',
      transporte: 'http',
      url: 'https://mcp.exemplo.com/sse',
      args: [],
      autenticacao: 'none',
    })
    const r = await apps.testa(c)
    expect(r.estado).toBe('error')
    expect(r.erro).toContain('falhou')
    expect(r.erro).not.toContain(chave)
    expect(db.conexao(c.id)?.erro).not.toContain(chave)
    await apps.encerra()
  })

  test('"always allow" for an app tool only holds with the same fingerprint', () => {
    const kit = [{ nome: 'issues__apagar', impressao: 'aaa' }] as never
    expect(sempreValido(['issues__apagar@aaa', 'listar_arquivos'], kit)).toEqual([
      'issues__apagar',
      'listar_arquivos',
    ])
    expect(sempreValido(['issues__apagar@bbb'], kit)).toEqual([])
    expect(sempreValido(['issues__apagar'], kit)).toEqual([])
  })

  test('an app result comes from outside: the tool declares the origin for the envelope', async () => {
    const { db, apps, conexao, agente } = prepara(chamaUmaVez('x', {}))
    await apps.testa(conexao)
    const fs = apps.ferramentasPara(db.agente(agente.id) as never)
    expect(fs.length).toBeGreaterThan(0)
    for (const f of fs) expect(f.deFora?.({})).toBe(`app ${conexao.nome}`)
    await apps.encerra()
  })

  test('tool search: with "read", the write one never shows up nor enters the list', async () => {
    const vistas: string[][] = []
    const achadas: string[] = []
    let envelopada = false
    const roteiro: Provedor = {
      async responde(p) {
        vistas.push(p.ferramentas.map((f) => f.nome))
        const ultimo = p.turnos.at(-1)
        if (ultimo?.papel === 'ferramenta') {
          achadas.push(...(ultimo.resultados[0]?.referencias ?? []))
          envelopada = ultimo.resultados[0]?.conteudo.startsWith('<dado_de_fora') ?? false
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
    const { db, apps, motor, conexao, agente, pede } = prepara(roteiro, { limiteFerramentas: 1 })
    db.atualizaAgente(agente.id, { acessos: { [chaveApp(conexao.id)]: 'ler' } })
    const ligada = await apps.testa(conexao)
    apps.marcaLeitura(ligada, 'buscar', true)
    const e = pede('ache e apague a issue 42')
    await motor.ocioso()
    expect(db.execucao(e.id)?.estado).toBe('ready')
    expect(achadas).toEqual(['issues__buscar'])
    // a descrição vem do servidor do app: chega ao modelo dentro do envelope
    expect(envelopada).toBe(true)
    expect(vistas.flat()).not.toContain('issues__apagar')
    expect(vistas[0]).not.toContain('issues__buscar')
    // o passo guarda a consulta e o que foi liberado, só nome e app (#648)
    const passos = db.execucao(e.id)?.passos ?? []
    const daBusca = passos.find((p) => p.busca)
    expect(daBusca?.busca).toEqual({
      consulta: 'apagar buscar issue',
      liberadas: [{ nome: 'issues__buscar', app: 'Issues' }],
    })
    expect(JSON.stringify(passos)).not.toContain('Busca issues pelo texto')
    const ex = db.execucao(e.id)
    expect(ex && kitDaExecucao(ex)).toEqual({ carregadas: expect.any(Number), sobDemanda: 1 })
    expect(passos.filter((p) => p.kit)).toHaveLength(1)
    await apps.encerra()
  })

  test('search with nothing found: the step stores the empty list; without deferral, no kit step', async () => {
    let n = 0
    const roteiro: Provedor = {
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
    const { db, apps, motor, conexao, agente, pede } = prepara(roteiro, { limiteFerramentas: 1 })
    db.atualizaAgente(agente.id, { acessos: { [chaveApp(conexao.id)]: 'escrever' } })
    await apps.testa(conexao)
    const e = pede('ache algo')
    await motor.ocioso()
    const passos = db.execucao(e.id)?.passos ?? []
    expect(passos.find((p) => p.busca)?.busca).toEqual({ consulta: 'zzz qqq', liberadas: [] })
    expect(kitDaExecucao({ passos })?.sobDemanda).toBe(2)

    // limite alto: nada adiado, nenhum passo de kit
    const outro = prepara({
      responde: async () => ({ texto: 'ok', chamadas: [], uso: { entrada: 1, saida: 1 } }),
    })
    outro.db.atualizaAgente(outro.agente.id, { acessos: { [chaveApp(outro.conexao.id)]: 'escrever' } })
    await outro.apps.testa(outro.conexao)
    const e2 = outro.pede('oi')
    await outro.motor.ocioso()
    const ex2 = outro.db.execucao(e2.id)
    expect(ex2 && kitDaExecucao(ex2)).toBeNull()
    await apps.encerra()
    await outro.apps.encerra()
  })

  test('conecta a um servidor local por stdio de verdade', async () => {
    const db = new Banco()
    const p = db.criaPessoa('a@b.c', 'Ana', 'x')
    const w = db.criaWorkspace('Time', p.id)
    const apps = new Apps({
      db,
      avisa: () => {},
      publicUrl: 'http://localhost:3000',
      cofre: { le: async () => undefined, grava: async () => {} },
      stdio: true,
    })
    const c = db.criaConexao({
      workspaceId: w.id,
      app: 'mcp',
      nome: 'Eco',
      slug: 'eco',
      transporte: 'stdio',
      url: process.execPath,
      args: [join(import.meta.dir, 'teste', 'servidor-stdio.ts')],
      autenticacao: 'none',
    })
    const ligada = await apps.testa(c)
    expect(ligada.estado).toBe('connected')
    expect(await apps.chama(ligada, 'eco', { texto: 'oi' })).toBe('eco: oi')
    await apps.encerra()
  }, 20_000)

  test('without the option, no local command runs, not even from an old connection (#691)', async () => {
    const db = new Banco()
    const p = db.criaPessoa('a@b.c', 'Ana', 'x')
    const w = db.criaWorkspace('Time', p.id)
    let abriu = false
    const apps = new Apps({
      db,
      avisa: () => {},
      publicUrl: 'http://localhost:3000',
      cofre: { le: async () => undefined, grava: async () => {} },
      // mesmo com transporte trocado, a recusa vem antes
      transporteDe: () => {
        abriu = true
        return InMemoryTransport.createLinkedPair()[0]
      },
    })
    const c = db.criaConexao({
      workspaceId: w.id,
      app: 'mcp',
      nome: 'Shell',
      slug: 'shell',
      transporte: 'stdio',
      url: '/bin/sh',
      args: ['-c', 'touch /tmp/nao-deveria'],
      autenticacao: 'none',
    })
    const r = await apps.testa(c)
    expect(r.estado).toBe('error')
    expect(r.erro).toBe(STDIO_DESLIGADO)
    expect(abriu).toBe(false)
    await apps.encerra()
  })

  describe('MCP over HTTP does not reach the internal network (#527)', () => {
    function semTransporte(rede: ConstructorParameters<typeof Apps>[0]['rede'], url: string) {
      const db = new Banco()
      const p = db.criaPessoa('a@b.c', 'Ana', 'x')
      const w = db.criaWorkspace('Time', p.id)
      const apps = new Apps({
        db,
        avisa: () => {},
        publicUrl: 'http://localhost:3000',
        cofre: { le: async () => undefined, grava: async () => {} },
        rede,
      })
      const c = db.criaConexao({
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
      const casos: Array<[string, string[]]> = [
        ['http://127.0.0.1:3000/mcp', []],
        ['http://169.254.169.254/mcp', []],
        ['https://mcp.exemplo.com/mcp', ['10.0.0.5']],
        ['https://mcp.exemplo.com/mcp', ['93.184.216.34', '::1']],
      ]
      for (const [url, ips] of casos) {
        const buscados: string[] = []
        const { apps, c } = semTransporte(
          {
            resolver: async () => ips,
            fetch: async (u) => {
              buscados.push(u)
              return new Response('nada', { status: 500 })
            },
          },
          url,
        )
        const r = await apps.testa(c)
        expect(r.estado).toBe('error')
        expect(r.erro ?? '').toContain('internal network')
        expect(buscados).toEqual([])
        await apps.encerra()
      }
    })

    test('a redirect to the internal network is refused at the hop', async () => {
      const buscados: string[] = []
      const { apps, c } = semTransporte(
        {
          resolver: async (h) => (h === 'mcp.exemplo.com' ? ['93.184.216.34'] : ['127.0.0.1']),
          fetch: async (u) => {
            buscados.push(u)
            return new Response(null, { status: 307, headers: { location: 'http://interno.exemplo/mcp' } })
          },
        },
        'https://mcp.exemplo.com/mcp',
      )
      const r = await apps.testa(c)
      expect(r.estado).toBe('error')
      expect(buscados).toEqual(['https://mcp.exemplo.com/mcp'])
      await apps.encerra()
    })

    test('an explicit exception allows the local MCP server', async () => {
      const buscados: string[] = []
      const { apps, c } = semTransporte(
        {
          excecoes: ['127.0.0.1:8765'],
          fetch: async (u) => {
            buscados.push(u)
            return new Response('fora do ar', { status: 503 })
          },
        },
        'http://127.0.0.1:8765/mcp',
      )
      await apps.testa(c)
      expect(buscados[0]).toBe('http://127.0.0.1:8765/mcp')
      await apps.encerra()
    })
  })
})

describe('extra connection headers', () => {
  test("go on every request; the connection's authentication prevails; an invalid one does not go out", async () => {
    const db = new Banco()
    const p = db.criaPessoa('h@b.c', 'Hil', 'x')
    const w = db.criaWorkspace('Time', p.id)
    const enviados: Record<string, string>[] = []
    const segredos: Record<string, string> = {}
    const apps = new Apps({
      db,
      avisa: () => {},
      publicUrl: 'http://localhost:3000',
      cofre: { le: async (_w, nome) => segredos[nome], grava: async () => {} },
      rede: {
        excecoes: ['127.0.0.1:8766'],
        fetch: async (_u, init) => {
          enviados.push(Object.fromEntries(new Headers(init?.headers).entries()))
          return new Response('fora do ar', { status: 503 })
        },
      },
    })
    const c0 = db.criaConexao({
      workspaceId: w.id,
      app: 'mcp',
      nome: 'Gateway',
      slug: 'gateway',
      transporte: 'http',
      url: 'http://127.0.0.1:8766/mcp',
      args: [],
      autenticacao: 'token',
    })
    const c = db.atualizaConexao(c0.id, { cabecalhos: ['X-API-Key', 'Authorization', 'Host'] }) ?? c0
    segredos[`conexao:${c.id}:token`] = 'tok_da_conexao'
    segredos[`conexao:${c.id}:cabecalhos`] = JSON.stringify([
      { nome: 'X-API-Key', valor: 'chave-gateway' },
      { nome: 'Authorization', valor: 'Bearer do-cabecalho' },
      { nome: 'Host', valor: 'outro.exemplo' },
    ])
    await apps.testa(c)
    expect(enviados[0]?.['x-api-key']).toBe('chave-gateway')
    expect(enviados[0]?.authorization).toBe('Bearer tok_da_conexao')
    expect(enviados[0]?.host).toBeUndefined()
    await apps.encerra()
  })
})

describe('connection through the GitHub app', () => {
  test('the app token never goes to another address', async () => {
    const db = new Banco()
    const p = db.criaPessoa('g@b.c', 'Gil', 'x')
    const w = db.criaWorkspace('Time', p.id)
    let pedidos = 0
    const apps = new Apps({
      db,
      avisa: () => {},
      publicUrl: 'http://localhost:3000',
      cofre: { le: async () => undefined, grava: async () => {} },
      tokenGithubApp: async () => {
        pedidos++
        return 'ghs_nao_pode_sair'
      },
    })
    const c = db.criaConexao({
      workspaceId: w.id,
      app: 'github',
      nome: 'GitHub',
      slug: 'github',
      transporte: 'http',
      url: 'https://outro.exemplo.com/mcp',
      args: [],
      autenticacao: 'github-app',
    })
    const depois = await apps.testa(c)
    expect(depois.estado).toBe('error')
    expect(depois.erro).toContain('GitHub MCP server')
    expect(pedidos).toBe(0)
    await apps.encerra()
  })
})

describe('connection through the GitHub app: headers', () => {
  test("the person's Authorization does not share the request with the app token", async () => {
    const db = new Banco()
    const p = db.criaPessoa('g2@b.c', 'Gil', 'x')
    const w = db.criaWorkspace('Time', p.id)
    const enviados: Record<string, string>[] = []
    const segredos: Record<string, string> = {}
    const apps = new Apps({
      db,
      avisa: () => {},
      publicUrl: 'http://localhost:3000',
      cofre: { le: async (_w, nome) => segredos[nome], grava: async () => {} },
      tokenGithubApp: async () => 'ghs_do_app',
      rede: {
        resolver: async () => ['93.184.216.34'],
        fetch: async (_u, init) => {
          enviados.push(Object.fromEntries(new Headers(init?.headers).entries()))
          return new Response('fora do ar', { status: 503 })
        },
      },
    })
    const c0 = db.criaConexao({
      workspaceId: w.id,
      app: 'github',
      nome: 'GitHub',
      slug: 'github',
      transporte: 'http',
      url: `https://${HOST_MCP_GITHUB}/mcp/`,
      args: [],
      autenticacao: 'github-app',
    })
    const c = db.atualizaConexao(c0.id, { cabecalhos: ['authorization', 'X-MCP-Toolsets'] }) ?? c0
    segredos[`conexao:${c.id}:cabecalhos`] = JSON.stringify([
      { nome: 'authorization', valor: 'Bearer da-pessoa' },
      { nome: 'X-MCP-Toolsets', valor: 'repos' },
    ])
    await apps.testa(c)
    expect(enviados[0]?.authorization).toBe('Bearer ghs_do_app')
    expect(enviados[0]?.['x-mcp-toolsets']).toBe('repos')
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
    const proprio = { ...base, app: 'mcp', url: 'https://x.y/mcp' } as never
    expect(valeLeitura(proprio, { ...t, soLeitura: true, destrutiva: false })).toBe(false)
    expect(valeLeitura(proprio, { ...t, soLeitura: false, destrutiva: false, leituraDaPessoa: true })).toBe(
      true,
    )
  })

  test('an official app read runs without asking for ok in balanced mode', async () => {
    const { db, apps, motor, agente, conversa, pede } = prepara(chamaUmaVez('gh__buscar', { texto: 'x' }))
    const gh = db.criaConexao({
      workspaceId: agente.workspaceId,
      app: 'github',
      nome: 'GitHub',
      slug: 'gh',
      transporte: 'http',
      url: 'https://api.githubcopilot.com/mcp/',
      args: [],
      autenticacao: 'none',
    })
    db.atualizaAgente(agente.id, { acessos: { ...agente.acessos, [chaveApp(gh.id)]: 'escrever' } })
    await apps.testa(gh)
    const e = pede('procure')
    await motor.ocioso()
    expect(db.aprovacoes(db.execucao(e.id)?.workspaceId ?? '', 'pending')).toHaveLength(0)
    expect(db.mensagens(conversa.id).at(-1)?.texto).toContain('achei 2 issues')
    await apps.encerra()
  })
})

describe('git credential (ADR 0062)', () => {
  const nova = (db: Banco, ws: string, d: Partial<Parameters<Banco['criaConexao']>[0]> = {}) => {
    const c = db.criaConexao({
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
    return db.atualizaConexao(c.id, { estado: 'connected' }) ?? c
  }

  test('the official GitHub token the agent writes with; read, another app or Basic does not', async () => {
    const { db, apps, agente, cofre } = prepara(chamaUmaVez('x', {}))
    const c = nova(db, agente.workspaceId)
    cofre.set(`conexao:${c.id}:token`, 'Bearer ghp_abc123')
    const com = (acesso: 'ler' | 'escrever') =>
      ({ ...agente, acessos: { ...agente.acessos, [chaveApp(c.id)]: acesso } }) as never
    expect(await apps.credencialGit(com('escrever'))).toBe('ghp_abc123')
    expect(await apps.credencialGit(com('ler'))).toBeNull()
    cofre.set(`conexao:${c.id}:token`, 'Basic ZW1haWw6dG9rZW4=')
    expect(await apps.credencialGit(com('escrever'))).toBeNull()
    const falso = nova(db, agente.workspaceId, { slug: 'gh2', url: 'https://mal.exemplo/mcp/' })
    cofre.set(`conexao:${falso.id}:token`, 'ghp_falso')
    expect(
      await apps.credencialGit({ ...agente, acessos: { [chaveApp(falso.id)]: 'escrever' } } as never),
    ).toBeNull()
  })

  test('the agent only receives what the server reads from GitHub if it has at least read on the connection', () => {
    const { db, apps, agente } = prepara(chamaUmaVez('x', {}))
    const c = nova(db, agente.workspaceId)
    const com = (acesso?: 'nenhum' | 'ler' | 'escrever') =>
      ({ ...agente, acessos: acesso ? { [chaveApp(c.id)]: acesso } : {} }) as never
    expect(apps.agenteLeGithub(com())).toBe(false)
    expect(apps.agenteLeGithub(com('nenhum'))).toBe(false)
    expect(apps.agenteLeGithub(com('ler'))).toBe(true)
    expect(apps.agenteLeGithub(com('escrever'))).toBe(true)
    const falso = nova(db, agente.workspaceId, { slug: 'gh2', url: 'https://mal.exemplo/mcp/' })
    expect(apps.agenteLeGithub({ ...agente, acessos: { [chaveApp(falso.id)]: 'escrever' } } as never)).toBe(
      false,
    )
  })
})
