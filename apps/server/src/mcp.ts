import { dateTimeInTimezone, englishTool, timezoneHour } from '@broto/types'
import type { Context } from 'hono'

export interface McpTool {
  nome: string
  descricao: string
  parametros: Record<string, unknown>
}

export interface McpCatalog {
  nome: string
  instrucoes: string
  ferramentas: McpTool[]
  chama: (
    name: string,
    args: Record<string, unknown>,
  ) => Promise<{ texto: string; imagem?: string; erro?: boolean }>
}

interface RequestRecord {
  jsonrpc: '2.0'
  id?: string | number | null
  method: string
  params?: Record<string, unknown>
}

const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05']

async function um(p: RequestRecord, cat: McpCatalog) {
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
        serverInfo: { name: cat.nome, version: '0.2.0' },
        instructions: cat.instrucoes,
      })
    }
    case 'ping':
      return ok({})
    case 'tools/list':
      return ok({
        tools: cat.ferramentas.map((f) => ({
          name: f.nome,
          description: f.descricao,
          inputSchema: { type: 'object', properties: {}, ...f.parametros },
        })),
      })
    case 'tools/call': {
      const name = englishTool(String(p.params?.name ?? ''))
      if (!cat.ferramentas.some((f) => f.nome === name))
        return error(-32602, `ferramenta desconhecida: ${name}`)
      try {
        const r = await cat.chama(name, (p.params?.arguments as Record<string, unknown>) ?? {})
        return ok({
          content: [
            { type: 'text', text: r.texto || '(feito)' },
            ...(r.imagem ? [{ type: 'image', data: r.imagem, mimeType: 'image/png' }] : []),
          ],
          isError: Boolean(r.erro),
        })
      } catch (e) {
        return ok({ content: [{ type: 'text', text: `Erro: ${(e as Error).message}` }], isError: true })
      }
    }
    default:
      return error(-32601, `unknown method: ${p.method}`)
  }
}

export async function replyMcp(c: Context, cat: McpCatalog | null): Promise<Response> {
  if (c.req.method === 'GET') return c.text('Use POST (MCP HTTP transport, without an SSE stream).', 405)
  if (c.req.method === 'DELETE') return c.body(null, 200)
  if (!cat)
    return c.json(
      { jsonrpc: '2.0', id: null, error: { code: -32001, message: 'invalid or expired token' } },
      401,
    )
  let body: RequestRecord | RequestRecord[]
  try {
    body = (await c.req.json()) as RequestRecord | RequestRecord[]
  } catch {
    return c.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'invalid JSON' } }, 400)
  }
  const list = Array.isArray(body) ? body : [body]
  const reply = async () => {
    const responses = (
      await Promise.all(list.filter((p) => p.id !== undefined).map((p) => um(p, cat)))
    ).filter(Boolean)
    return Array.isArray(body) ? responses : responses[0]
  }
  if (!list.some((p) => p.id !== undefined)) {
    await reply()
    return c.body(null, 202)
  }
  const long = list.some((p) => p.method === 'tools/call')
  if (long && (c.req.header('accept') ?? '').includes('text/event-stream'))
    return inFlow(reply, c.req.raw.signal)
  return c.json(await reply())
}

export function inFlow(reply: () => Promise<unknown>, signal?: AbortSignal, pingMs = 20_000): Response {
  const code = new TextEncoder()
  let ping: ReturnType<typeof setInterval> | undefined
  let closed = false
  const body = new ReadableStream<Uint8Array>({
    start(ctl) {
      const send = (t: string) => {
        if (!closed) ctl.enqueue(code.encode(t))
      }
      send(': aberto\n\n')
      ping = setInterval(() => send(': ping\n\n'), pingMs)
      signal?.addEventListener('abort', () => clearInterval(ping), { once: true })
      reply()
        .then((r) => send(`event: message\ndata: ${JSON.stringify(r)}\n\n`))
        .catch(() =>
          send(
            `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32603, message: 'internal error while replying' } })}\n\n`,
          ),
        )
        .finally(() => {
          clearInterval(ping)
          if (closed) return
          closed = true
          ctl.close()
        })
    },
    cancel() {
      closed = true
      clearInterval(ping)
    },
  })
  return new Response(body, {
    headers: {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache, no-transform',
      'x-accel-buffering': 'no',
    },
  })
}

type Api = (method: string, path: string, body?: unknown) => Promise<{ status: number; dados: unknown }>

const obj = (props: Record<string, unknown>, required: string[] = []) => ({ properties: props, required })
const str = (description: string) => ({ type: 'string', description })
const WS = { workspace: str('workspace name or id; empty: the first one') }

interface ApiMessage {
  id: string
  autorTipo: string
  autorId: string | null
  texto: string
  partes: { tipo: string; aprovacaoId?: string; propostaId?: string; titulo?: string; texto?: string }[]
  criadoEm: number
}
interface ApiAgent {
  id: string
  nome: string
  funcao: string
  estado: string
  provedor: string
  modelo: string
  arquivado?: boolean
  pausado?: boolean
}

export function personCatalog(api: Api, personName: string): McpCatalog {
  const get = async <T>(method: string, path: string, body?: unknown): Promise<T> => {
    const r = await api(method, path, body)
    if (r.status >= 400) {
      const e = r.dados as { erro?: string } | null
      throw new Error(e?.erro ?? `a API respondeu ${r.status}`)
    }
    return r.dados as T
  }
  const workspace = async (ref: unknown) => {
    const account = await get<{ workspaces: { id: string; nome: string; ajustes?: { fuso?: string } }[] }>(
      'GET',
      '/api/account',
    )
    const r = String(ref ?? '')
      .trim()
      .toLowerCase()
    const w = r
      ? account.workspaces.find((x) => x.id === r || x.nome.toLowerCase() === r)
      : account.workspaces[0]
    if (!w)
      throw new Error(
        `there is no such workspace. Yours: ${account.workspaces.map((x) => x.nome).join(', ')}`,
      )
    return w
  }
  const agent = async (ws: string, ref: unknown) => {
    const list = await get<ApiAgent[]>('GET', `/api/w/${ws}/agents`)
    const r = String(ref ?? '')
      .replace(/^@/, '')
      .trim()
      .toLowerCase()
    const a = list.find((x) => !x.arquivado && (x.id === r || x.nome.toLowerCase() === r))
    if (!a)
      throw new Error(
        `there is no agent "${ref}". Agents: ${list
          .filter((x) => !x.arquivado)
          .map((x) => x.nome)
          .join(', ')}`,
      )
    return a
  }
  const explain = (m: ApiMessage, names: Map<string, string>, timezone = '') => {
    const who =
      m.autorTipo === 'person'
        ? (names.get(m.autorId ?? '') ?? 'pessoa')
        : (names.get(m.autorId ?? '') ?? m.autorTipo)
    const extra = m.partes
      .map((p) =>
        p.tipo === 'aprovacao'
          ? `[asks for approval: ${p.aprovacaoId}]`
          : p.tipo === 'proposta'
            ? `[proposta: ${p.propostaId}]`
            : p.tipo === 'erro'
              ? `[erro: ${p.texto}]`
              : p.titulo
                ? `[${p.tipo}: ${p.titulo}]`
                : '',
      )
      .filter(Boolean)
      .join(' ')
    return `${timezoneHour(m.criadoEm, timezone)} ${who}: ${m.texto}${extra ? ` ${extra}` : ''}`
  }
  const namesOf = async (ws: string) => {
    const p = await get<{ agentes: ApiAgent[]; membros: { id: string; nome: string }[] }>(
      'GET',
      `/api/w/${ws}`,
    )
    return new Map([...p.agentes, ...p.membros].map((x) => [x.id, x.nome]))
  }

  const tools: (McpTool & { faz: (a: Record<string, unknown>) => Promise<string> })[] = [
    {
      nome: 'view_workspaces',
      descricao: "Lists this person's workspaces in broto.chat.",
      parametros: obj({}),
      faz: async () => {
        const c = await get<{ workspaces: { id: string; nome: string }[] }>('GET', '/api/account')
        return c.workspaces.map((w) => `- ${w.nome} (${w.id})`).join('\n') || 'No workspaces.'
      },
    },
    {
      nome: 'view_team',
      descricao:
        "Shows a workspace's team: agents (role, state, brain), people, approvals and proposals waiting.",
      parametros: obj(WS),
      faz: async (a) => {
        const w = await workspace(a.workspace)
        const p = await get<{
          agentes: ApiAgent[]
          membros: { nome: string; cargo: string }[]
          aprovacoes: { id: string; titulo: string }[]
          propostas: { id: string; titulo: string }[]
          workspace: { ajustes: { principalId?: string | null } }
        }>('GET', `/api/w/${w.id}`)
        return [
          `Workspace ${w.nome} (${w.id})`,
          `Agents:\n${p.agentes
            .filter((x) => !x.arquivado)
            .map(
              (x) =>
                `- ${x.nome}${x.id === p.workspace.ajustes.principalId ? ' (main)' : ''}: ${x.funcao || 'no role'} · ${x.pausado ? 'paused' : x.estado} · ${x.provedor}/${x.modelo}`,
            )
            .join('\n')}`,
          `People: ${p.membros.map((m) => `${m.nome} (${m.cargo})`).join(', ')}`,
          p.aprovacoes.length
            ? `Approvals waiting: ${p.aprovacoes.map((x) => `${x.titulo} [${x.id}]`).join('; ')}`
            : '',
          p.propostas.length
            ? `Propostas abertas: ${p.propostas.map((x) => `${x.titulo} [${x.id}]`).join('; ')}`
            : '',
        ]
          .filter(Boolean)
          .join('\n\n')
      },
    },
    {
      nome: 'converse',
      descricao:
        "Sends a message to an agent, in this person's direct conversation with it, and waits for the reply (up to esperar_segundos). If it asks for approval, the reply shows the id to decide with decide_approval.",
      parametros: obj(
        {
          agente: str('agent name (e.g. Seiva)'),
          mensagem: str('what to say'),
          esperar_segundos: {
            type: 'number',
            description: 'how long to wait for the reply (default 120, max 600)',
          },
          ...WS,
        },
        ['agente', 'mensagem'],
      ),
      faz: async (a) => {
        const w = await workspace(a.workspace)
        const agentEntry = await agent(w.id, a.agente)
        const conversation = await get<{ id: string }>(
          'POST',
          `/api/w/${w.id}/agents/${agentEntry.id}/conversation`,
        )
        const my = await get<ApiMessage>('POST', `/api/w/${w.id}/conversations/${conversation.id}/messages`, {
          texto: String(a.mensagem ?? ''),
        })
        const limit = Date.now() + Math.min(600, Number(a.esperar_segundos) || 120) * 1000
        const names = await namesOf(w.id)
        let lastChange = Date.now()
        let seenList = 0
        while (Date.now() < limit) {
          await new Promise((r) => setTimeout(r, 1500))
          const ms = (
            await get<ApiMessage[]>('GET', `/api/w/${w.id}/conversations/${conversation.id}/messages`)
          ).filter((m) => m.criadoEm >= my.criadoEm && m.id !== my.id && m.autorTipo !== 'person')
          if (ms.length !== seenList) {
            seenList = ms.length
            lastChange = Date.now()
          }
          const now = (await get<ApiAgent[]>('GET', `/api/w/${w.id}/agents`)).find(
            (x) => x.id === agentEntry.id,
          )
          const stopped = !now || ['idle', 'waiting', 'failed', 'sleeping'].includes(now.estado)
          if (ms.length && stopped && Date.now() - lastChange > 2000)
            return ms.map((m) => explain(m, names, w.ajustes?.fuso)).join('\n')
        }
        return `${agentEntry.nome} is still working. Read later with read_conversation.`
      },
    },
    {
      nome: 'read_conversation',
      descricao: "Reads the latest messages of this person's direct conversation with an agent.",
      parametros: obj({ agente: str('agent name'), limite: { type: 'number' }, ...WS }, ['agente']),
      faz: async (a) => {
        const w = await workspace(a.workspace)
        const agentEntry = await agent(w.id, a.agente)
        const conversation = await get<{ id: string }>(
          'POST',
          `/api/w/${w.id}/agents/${agentEntry.id}/conversation`,
        )
        const ms = await get<ApiMessage[]>('GET', `/api/w/${w.id}/conversations/${conversation.id}/messages`)
        const names = await namesOf(w.id)
        return (
          ms
            .slice(-Math.min(80, Number(a.limite) || 20))
            .map((m) => explain(m, names, w.ajustes?.fuso))
            .join('\n') || 'Conversa vazia.'
        )
      },
    },
    {
      nome: 'decide_approval',
      descricao:
        "Approves or declines an agent's request for ok (the id shows in the conversation or in view_team).",
      parametros: obj(
        {
          aprovacao: str('approval id'),
          decisao: { type: 'string', enum: ['aprovar', 'recusar'] },
          ...WS,
        },
        ['aprovacao', 'decisao'],
      ),
      faz: async (a) => {
        const w = await workspace(a.workspace)
        await get('POST', `/api/w/${w.id}/approvals/${String(a.aprovacao)}`, {
          decisao: a.decisao === 'aprovar' ? 'approved' : 'declined',
        })
        return a.decisao === 'aprovar' ? 'Aprovado. O agente segue.' : 'Recusado.'
      },
    },
    {
      nome: 'decide_proposal',
      descricao:
        'Applies or declines a change proposal from the main agent (the id shows in the conversation or in view_team).',
      parametros: obj(
        { proposta: str('proposal id'), decisao: { type: 'string', enum: ['aplicar', 'recusar'] }, ...WS },
        ['proposta', 'decisao'],
      ),
      faz: async (a) => {
        const w = await workspace(a.workspace)
        const r = await get<{ estado: string }>(
          'POST',
          `/api/w/${w.id}/proposals/${String(a.proposta)}/${a.decisao === 'aplicar' ? 'apply' : 'reject'}`,
        )
        return `Proposta ${r.estado}.`
      },
    },
    {
      nome: 'change_history',
      descricao: 'The latest configuration changes in the workspace (by people and agents).',
      parametros: obj(WS),
      faz: async (a) => {
        const w = await workspace(a.workspace)
        const ms = await get<
          { acao: string; alvoTipo: string; alvoNome: string; criadoEm: number; motivo: string }[]
        >('GET', `/api/w/${w.id}/changes?limite=25`)
        return (
          ms
            .map(
              (m) =>
                `- ${dateTimeInTimezone(m.criadoEm, w.ajustes?.fuso ?? '')}: ${m.acao} ${m.alvoTipo} ${m.alvoNome}${m.motivo ? ` (${m.motivo})` : ''}`,
            )
            .join('\n') || 'No changes.'
        )
      },
    },
  ]
  return {
    nome: 'broto.chat',
    instrucoes: `You enter broto.chat as ${personName}: talk to their agents (converse), read the conversations and decide approvals and proposals. Everything you do shows up as done by them. Start with view_team.`,
    ferramentas: tools,
    chama: async (name, args) => {
      const f = tools.find((x) => x.nome === name)
      if (!f) return { texto: `there is no ${name}`, erro: true }
      return { texto: await f.faz(args) }
    },
  }
}
