import { describe, expect, test } from 'bun:test'
import { Banco } from '@broto/db'
import { type Aviso, semTodosOsGrupos } from '@broto/tipos'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { Apps } from './apps'

describe('endereço que liga todos os grupos de ferramentas', () => {
  test('sai o toolsets=all, ficam os outros parâmetros e os grupos escolhidos', () => {
    expect(semTodosOsGrupos('https://mcp.datadoghq.com/v1/mcp?toolsets=all')).toBe(
      'https://mcp.datadoghq.com/v1/mcp',
    )
    expect(semTodosOsGrupos('https://mcp.datadoghq.eu/v1/mcp?toolsets=all,apm&x=1')).toBe(
      'https://mcp.datadoghq.eu/v1/mcp?x=1',
    )
    expect(semTodosOsGrupos('https://mcp.datadoghq.com/v1/mcp?toolsets=core,apm')).toBe(
      'https://mcp.datadoghq.com/v1/mcp?toolsets=core,apm',
    )
    expect(semTodosOsGrupos('https://mcp.sentry.dev/mcp')).toBe('https://mcp.sentry.dev/mcp')
    expect(semTodosOsGrupos('não é endereço')).toBe('não é endereço')
  })

  test('na subida, a conexão antiga perde o toolsets=all, mantém o login e refaz a lista de ferramentas', async () => {
    const db = new Banco()
    const p = db.criaPessoa('a@b.c', 'Ana', 'x')
    const w = db.criaWorkspace('Time', p.id)
    const s = new McpServer({ name: 'datadog', version: '1.0.0' })
    s.registerTool('search_logs', { description: 'Busca logs' }, async () => ({ content: [] }))
    const enderecos: string[] = []
    const avisos: Aviso[] = []
    const cofre = new Map<string, string>([['conexao:x:oauth', '{"tokens":{"access_token":"a"}}']])
    const apps = new Apps({
      db,
      avisa: (_w, a) => avisos.push(a),
      publicUrl: 'http://localhost:3000',
      cofre: { le: async (_w, n) => cofre.get(n), grava: async () => {} },
      transporteDe: (c) => {
        enderecos.push(c.url)
        const [cliente, servidor] = InMemoryTransport.createLinkedPair()
        s.connect(servidor)
        return cliente
      },
    })
    const nova = (slug: string) =>
      db.criaConexao({
        workspaceId: w.id,
        app: 'datadog',
        nome: 'Datadog',
        slug,
        transporte: 'http',
        url: 'https://mcp.datadoghq.com/v1/mcp?toolsets=all',
        args: [],
        autenticacao: 'oauth',
      })
    const ligada = nova('dd')
    db.atualizaConexao(ligada.id, { estado: 'connected' })
    const desligada = nova('dd2')
    await apps.corrigeEnderecosAntigos()
    expect(db.conexao(ligada.id)?.url).toBe('https://mcp.datadoghq.com/v1/mcp')
    expect(enderecos).toEqual(['https://mcp.datadoghq.com/v1/mcp'])
    expect(db.conexao(ligada.id)?.ferramentas.map((f) => f.nome)).toEqual(['search_logs'])
    expect(db.conexao(ligada.id)?.autenticacao).toBe('oauth')
    expect(db.conexao(desligada.id)?.url).toBe('https://mcp.datadoghq.com/v1/mcp')
    expect(avisos.filter((a) => a.tipo === 'conexao')).toHaveLength(2)
    await apps.encerra()
  })
})
