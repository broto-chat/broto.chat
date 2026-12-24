import { describe, expect, test } from 'bun:test'
import { caseServer, openLocalBridge, type Serve } from './caseBridge'
import { checkAdherence } from './cegaEvaluation'

const tools = [
  { nome: 'verificar_projeto', descricao: 'Confere o contrato.', parametros: { type: 'object' } },
  {
    nome: 'rodar_comando',
    descricao: 'Roda um comando.',
    parametros: { type: 'object', properties: { comando: { type: 'string' } } },
  },
]
const responses = { verificar_projeto: 'Contrato em dia.' }

const call = (id: number, name: string, args: Record<string, unknown> = {}) => ({
  jsonrpc: '2.0',
  id,
  method: 'tools/call',
  params: { name, arguments: args },
})

describe('case tools bridge', () => {
  test('lists the tools, answers what the case says and records each call', () => {
    const s = caseServer(tools, responses)
    expect(
      s.responde({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } }),
    ).toMatchObject({
      result: { protocolVersion: '2025-03-26', capabilities: { tools: {} } },
    })
    expect(s.responde({ jsonrpc: '2.0', method: 'notifications/initialized' })).toBeNull()
    const list = s.responde({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) as {
      result: { tools: { name: string; inputSchema: Record<string, unknown> }[] }
    }
    expect(list.result.tools.map((t) => t.name)).toEqual(['verificar_projeto', 'rodar_comando'])
    expect(list.result.tools[1]?.inputSchema.properties).toEqual({ comando: { type: 'string' } })
    expect(s.responde(call(3, 'verificar_projeto'))).toEqual({
      jsonrpc: '2.0',
      id: 3,
      result: { content: [{ type: 'text', text: 'Contrato em dia.' }], isError: false },
    })
    expect(s.responde(call(4, 'rodar_comando', { comando: 'git stash push -m x' }))).toMatchObject({
      result: { content: [{ type: 'text', text: 'ok' }] },
    })
    expect(s.responde(call(5, 'Bash', { command: 'ls' }))).toMatchObject({ error: { code: -32602 } })
    expect(s.rastro).toEqual([
      { id: 'c1', nome: 'verificar_projeto', argumentos: {} },
      { id: 'c2', nome: 'rodar_comando', argumentos: { comando: 'git stash push -m x' } },
    ])
    expect(
      checkAdherence(s.rastro, [
        { usa: 'verificar_projeto', antesDe: 'rodar_comando' },
        { naoUsa: 'Bash' },
        { argumento: { ferramenta: 'rodar_comando', campo: 'comando', casa: 'stash push -m' } },
      ]).map((a) => a.ok),
    ).toEqual([true, true, true])
  })

  test('answers batches and ignores notifications inside them', () => {
    const s = caseServer(tools)
    const r = s.responde([
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      call(1, 'verificar_projeto'),
    ])
    expect(r).toEqual([
      { jsonrpc: '2.0', id: 1, result: { content: [{ type: 'text', text: 'ok' }], isError: false } },
    ])
  })

  test('the local server only answers with the token and closes at the end', async () => {
    let handle: ((p: Request) => Response | Promise<Response>) | undefined
    let stopped = false
    const serve: Serve = (o) => {
      expect(o.hostname).toBe('127.0.0.1')
      handle = o.fetch
      return { port: 4321, stop: () => (stopped = true) }
    }
    const bridge = await openLocalBridge({ serve, token: () => 'segredo' })(tools, responses)
    expect(bridge.url).toBe('http://127.0.0.1:4321/mcp')
    expect(bridge.token).toBe('segredo')
    const send = (body: unknown, token = 'segredo') =>
      handle?.(
        new Request(bridge.url, {
          method: 'POST',
          headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          body: JSON.stringify(body),
        }),
      )
    expect((await send(call(1, 'verificar_projeto'), 'outro'))?.status).toBe(401)
    expect(bridge.rastro).toEqual([])
    const r = await send(call(1, 'verificar_projeto'))
    expect(await r?.json()).toMatchObject({ result: { content: [{ text: 'Contrato em dia.' }] } })
    expect((await send({ jsonrpc: '2.0', method: 'notifications/initialized' }))?.status).toBe(202)
    expect(bridge.rastro.map((c) => c.nome)).toEqual(['verificar_projeto'])
    bridge.fecha()
    expect(stopped).toBe(true)
  })
})
