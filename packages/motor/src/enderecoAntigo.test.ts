import { describe, expect, test } from 'bun:test'
import { Db } from '@broto/db'
import { type Notice, withoutAllGroup } from '@broto/tipos'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { Apps } from './apps'

describe('address that turns on all tool groups', () => {
  test('toolsets=all is dropped, the other parameters and the chosen groups stay', () => {
    expect(withoutAllGroup('https://mcp.datadoghq.com/v1/mcp?toolsets=all')).toBe(
      'https://mcp.datadoghq.com/v1/mcp',
    )
    expect(withoutAllGroup('https://mcp.datadoghq.eu/v1/mcp?toolsets=all,apm&x=1')).toBe(
      'https://mcp.datadoghq.eu/v1/mcp?x=1',
    )
    expect(withoutAllGroup('https://mcp.datadoghq.com/v1/mcp?toolsets=core,apm')).toBe(
      'https://mcp.datadoghq.com/v1/mcp?toolsets=core,apm',
    )
    expect(withoutAllGroup('https://mcp.sentry.dev/mcp')).toBe('https://mcp.sentry.dev/mcp')
    expect(withoutAllGroup('não é endereço')).toBe('não é endereço')
  })

  test('on upgrade, the old connection loses toolsets=all, keeps the login and rebuilds the tool list', async () => {
    const db = new Db()
    const p = db.createPerson('a@b.c', 'Ana', 'x')
    const w = db.createWorkspace('Time', p.id)
    const s = new McpServer({ name: 'datadog', version: '1.0.0' })
    s.registerTool('search_logs', { description: 'Busca logs' }, async () => ({ content: [] }))
    const enderecos: string[] = []
    const avisos: Notice[] = []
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
      db.createConnection({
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
    db.updateConnection(ligada.id, { estado: 'connected' })
    const desligada = nova('dd2')
    await apps.corrigeEnderecosAntigos()
    expect(db.connection(ligada.id)?.url).toBe('https://mcp.datadoghq.com/v1/mcp')
    expect(enderecos).toEqual(['https://mcp.datadoghq.com/v1/mcp'])
    expect(db.connection(ligada.id)?.ferramentas.map((f) => f.nome)).toEqual(['search_logs'])
    expect(db.connection(ligada.id)?.autenticacao).toBe('oauth')
    expect(db.connection(desligada.id)?.url).toBe('https://mcp.datadoghq.com/v1/mcp')
    expect(avisos.filter((a) => a.tipo === 'conexao')).toHaveLength(2)
    await apps.encerra()
  })
})
