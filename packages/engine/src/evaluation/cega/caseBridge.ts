import type { Call, ToolDefinition } from '../../history'

export const CLI_NATIVE = [
  'Bash',
  'BashOutput',
  'KillShell',
  'KillBash',
  'Read',
  'Write',
  'Edit',
  'MultiEdit',
  'NotebookEdit',
  'NotebookRead',
  'Glob',
  'Grep',
  'LS',
  'WebFetch',
  'WebSearch',
  'Task',
  'Agent',
  'TodoWrite',
  'ExitPlanMode',
  'Skill',
  'SlashCommand',
]

export interface BridgeOpen {
  url: string
  token: string
  rastro: Call[]
  fecha: () => void
}

export type CaseResponse = string | { casa?: string; depoisDe?: string; resposta: string }[]

export type CaseResponses = Record<string, CaseResponse>

export function responseOf(
  responses: CaseResponses | undefined,
  name: string,
  args: unknown,
  previous: Call[] = [],
): string {
  const r = responses?.[name]
  if (r === undefined) return 'ok'
  if (typeof r === 'string') return r
  const text = JSON.stringify(args ?? {})
  const doneAlready = previous.map((c) => `${c.nome} ${JSON.stringify(c.argumentos ?? {})}`)
  const match = (defaultValue: string, target: string) => new RegExp(defaultValue, 'i').test(target)
  const found = r.find(
    (x) =>
      (!x.casa || match(x.casa, text)) &&
      (!x.depoisDe || doneAlready.some((f) => match(x.depoisDe as string, f))),
  )
  return found?.resposta ?? 'ok'
}

export function responseTexts(responses: CaseResponses | undefined): [string, string][] {
  return Object.entries(responses ?? {}).flatMap(([n, r]): [string, string][] =>
    typeof r === 'string' ? [[n, r]] : r.map((x): [string, string] => [n, x.resposta]),
  )
}

export type OpenBridge = (
  tools: ToolDefinition[],
  responses?: CaseResponses,
) => Promise<BridgeOpen> | BridgeOpen

interface McpRequest {
  jsonrpc?: string
  id?: string | number | null
  method?: string
  params?: Record<string, unknown>
}

const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05']

export function caseServer(tools: ToolDefinition[], responses: CaseResponses = {}) {
  const trace: Call[] = []
  const um = (p: McpRequest) => {
    const ok = (result: unknown) => ({ jsonrpc: '2.0', id: p.id ?? null, result })
    const error = (code: number, message: string) => ({
      jsonrpc: '2.0',
      id: p.id ?? null,
      error: { code, message },
    })
    switch (p.method) {
      case 'initialize': {
        const requested = String(p.params?.protocolVersion ?? '')
        return ok({
          protocolVersion: VERSIONS.includes(requested) ? requested : VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'broto', version: '0.1.0' },
        })
      }
      case 'ping':
        return ok({})
      case 'tools/list':
        return ok({
          tools: tools.map((f) => ({
            name: f.nome,
            description: f.descricao,
            inputSchema: { type: 'object', properties: {}, ...f.parametros },
          })),
        })
      case 'tools/call': {
        const name = String(p.params?.name ?? '')
        if (!tools.some((f) => f.nome === name)) return error(-32602, `unknown tool: ${name}`)
        const args = (p.params?.arguments as Record<string, unknown> | undefined) ?? {}
        const text = responseOf(responses, name, args, trace)
        trace.push({ id: `c${trace.length + 1}`, nome: name, argumentos: args })
        return ok({
          content: [{ type: 'text', text: text }],
          isError: false,
        })
      }
      default:
        return error(-32601, `unknown method: ${p.method}`)
    }
  }
  const reply = (body: unknown): unknown => {
    const list = (Array.isArray(body) ? body : [body]) as McpRequest[]
    const mcpResponses = list.filter((p) => p.id !== undefined).map(um)
    if (!mcpResponses.length) return null
    return Array.isArray(body) ? mcpResponses : mcpResponses[0]
  }
  return { rastro: trace, responde: reply }
}

export interface Server {
  port?: number
  stop: (force?: boolean) => unknown
}

export type Serve = (o: {
  hostname: string
  port: number
  fetch: (request: Request) => Response | Promise<Response>
}) => Server

export function openLocalBridge(o: { serve?: Serve; token?: () => string } = {}): OpenBridge {
  const serve: Serve = o.serve ?? ((x) => Bun.serve(x))
  const generateToken = o.token ?? (() => crypto.randomUUID())
  return (tools, responses) => {
    const token = generateToken()
    const caseValue = caseServer(tools, responses)
    const server = serve({
      hostname: '127.0.0.1',
      port: 0,
      async fetch(request) {
        if (request.headers.get('authorization') !== `Bearer ${token}`)
          return Response.json(
            { jsonrpc: '2.0', id: null, error: { code: -32001, message: 'invalid token' } },
            { status: 401 },
          )
        if (request.method === 'DELETE') return new Response(null, { status: 200 })
        if (request.method !== 'POST') return new Response('Use POST.', { status: 405 })
        let body: unknown
        try {
          body = await request.json()
        } catch {
          return Response.json(
            { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'invalid JSON' } },
            { status: 400 },
          )
        }
        const r = caseValue.responde(body)
        return r === null ? new Response(null, { status: 202 }) : Response.json(r)
      },
    })
    return {
      url: `http://127.0.0.1:${server.port}/mcp`,
      token,
      rastro: caseValue.rastro,
      fecha: () => {
        server.stop(true)
      },
    }
  }
}
