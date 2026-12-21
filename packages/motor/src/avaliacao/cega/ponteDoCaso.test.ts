import { describe, expect, test } from 'bun:test'
import { confereAdesao } from './avaliacaoCega'
import { abrePonteLocal, type Serve, servidorDoCaso } from './ponteDoCaso'

const ferramentas = [
  { nome: 'verificar_projeto', descricao: 'Confere o contrato.', parametros: { type: 'object' } },
  {
    nome: 'rodar_comando',
    descricao: 'Roda um comando.',
    parametros: { type: 'object', properties: { comando: { type: 'string' } } },
  },
]
const respostas = { verificar_projeto: 'Contrato em dia.' }

const chama = (id: number, name: string, args: Record<string, unknown> = {}) => ({
  jsonrpc: '2.0',
  id,
  method: 'tools/call',
  params: { name, arguments: args },
})

describe('ponte das ferramentas do caso', () => {
  test('lista as ferramentas, responde o que o caso manda e grava cada chamada', () => {
    const s = servidorDoCaso(ferramentas, respostas)
    expect(
      s.responde({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } }),
    ).toMatchObject({
      result: { protocolVersion: '2025-03-26', capabilities: { tools: {} } },
    })
    expect(s.responde({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull()
    const lista = s.responde({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) as {
      result: { tools: { name: string; inputSchema: Record<string, unknown> }[] }
    }
    expect(lista.result.tools.map((t) => t.name)).toEqual(['verificar_projeto', 'rodar_comando'])
    expect(lista.result.tools[1]?.inputSchema.properties).toEqual({ comando: { type: 'string' } })
    expect(s.responde(chama(3, 'verificar_projeto'))).toEqual({
      jsonrpc: '2.0',
      id: 3,
      result: { content: [{ type: 'text', text: 'Contrato em dia.' }], isError: false },
    })
    expect(s.responde(chama(4, 'rodar_comando', { comando: 'git stash push -m x' }))).toMatchObject({
      result: { content: [{ type: 'text', text: 'ok' }] },
    })
    expect(s.responde(chama(5, 'Bash', { command: 'ls' }))).toMatchObject({ error: { code: -32602 } })
    expect(s.rastro).toEqual([
      { id: 'c1', nome: 'verificar_projeto', argumentos: {} },
      { id: 'c2', nome: 'rodar_comando', argumentos: { comando: 'git stash push -m x' } },
    ])
    expect(
      confereAdesao(s.rastro, [
        { usa: 'verificar_projeto', antesDe: 'rodar_comando' },
        { naoUsa: 'Bash' },
        { argumento: { ferramenta: 'rodar_comando', campo: 'comando', casa: 'stash push -m' } },
      ]).map((a) => a.ok),
    ).toEqual([true, true, true])
  })

  test('responde lotes e ignora notificações dentro deles', () => {
    const s = servidorDoCaso(ferramentas)
    const r = s.responde([
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      chama(1, 'verificar_projeto'),
    ])
    expect(r).toEqual([
      { jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: 'ok' }], isError: false } },
    ])
  })

  test('o servidor local só atende com o token e fecha no fim', async () => {
    let atende: ((p: Request) => Response | Promise<Response>) | undefined
    let parado = false
    const serve: Serve = (o) => {
      expect(o.hostname).toBe('127.0.0.1')
      atende = o.fetch
      return { port: 4321, stop: () => (parado = true) }
    }
    const ponte = await abrePonteLocal({ serve, token: () => 'segredo' })(ferramentas, respostas)
    expect(ponte.url).toBe('http://127.0.0.1:4321/mcp')
    expect(ponte.token).toBe('segredo')
    const manda = (corpo: unknown, token = 'segredo') =>
      atende?.(
        new Request(ponte.url, {
          method: 'POST',
          headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          body: JSON.stringify(corpo),
        }),
      )
    expect((await manda(chama(1, 'verificar_projeto'), 'outro'))?.status).toBe(401)
    expect(ponte.rastro).toEqual([])
    const r = await manda(chama(1, 'verificar_projeto'))
    expect(await r?.json()).toMatchObject({ result: { content: [{ text: 'Contrato em dia.' }] } })
    expect((await manda({ jsonrpc: '2.0', method: 'notifications/initialized' }))?.status).toBe(202)
    expect(ponte.rastro.map((c) => c.nome)).toEqual(['verificar_projeto'])
    ponte.fecha()
    expect(parado).toBe(true)
  })
})
