import { dateTimeInTimezone, timezoneHour } from '@broto/types'
import type { Context } from 'hono'

export interface FerramentaMcp {
  nome: string
  descricao: string
  parametros: Record<string, unknown>
}

export interface CatalogoMcp {
  nome: string
  instrucoes: string
  ferramentas: FerramentaMcp[]
  chama: (
    nome: string,
    args: Record<string, unknown>,
  ) => Promise<{ texto: string; imagem?: string; erro?: boolean }>
}

interface Pedido {
  jsonrpc: '2.0'
  id?: string | number | null
  method: string
  params?: Record<string, unknown>
}

const VERSOES = ['2025-06-18', '2025-03-26', '2024-11-05']

async function um(p: Pedido, cat: CatalogoMcp) {
  const ok = (result: unknown) => ({ jsonrpc: '2.0', id: p.id ?? null, result })
  const erro = (code: number, message: string) => ({
    jsonrpc: '2.0',
    id: p.id ?? null,
    error: { code, message },
  })
  switch (p.method) {
    case 'initialize': {
      const pedida = String(p.params?.protocolVersion ?? '')
      return ok({
        protocolVersion: VERSOES.includes(pedida) ? pedida : VERSOES[0],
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
      const nome = String(p.params?.name ?? '')
      if (!cat.ferramentas.some((f) => f.nome === nome))
        return erro(-32602, `ferramenta desconhecida: ${nome}`)
      try {
        const r = await cat.chama(nome, (p.params?.arguments as Record<string, unknown>) ?? {})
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
      return erro(-32601, `unknown method: ${p.method}`)
  }
}

export async function respondeMcp(c: Context, cat: CatalogoMcp | null): Promise<Response> {
  if (c.req.method === 'GET') return c.text('Use POST (MCP HTTP transport, without an SSE stream).', 405)
  if (c.req.method === 'DELETE') return c.body(null, 200)
  if (!cat)
    return c.json(
      { jsonrpc: '2.0', id: null, error: { code: -32001, message: 'invalid or expired token' } },
      401,
    )
  let corpo: Pedido | Pedido[]
  try {
    corpo = (await c.req.json()) as Pedido | Pedido[]
  } catch {
    return c.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'invalid JSON' } }, 400)
  }
  const lista = Array.isArray(corpo) ? corpo : [corpo]
  const responde = async () => {
    const respostas = (
      await Promise.all(lista.filter((p) => p.id !== undefined).map((p) => um(p, cat)))
    ).filter(Boolean)
    return Array.isArray(corpo) ? respostas : respostas[0]
  }
  if (!lista.some((p) => p.id !== undefined)) {
    await responde()
    return c.body(null, 202)
  }
  const longa = lista.some((p) => p.method === 'tools/call')
  if (longa && (c.req.header('accept') ?? '').includes('text/event-stream'))
    return emFluxo(responde, c.req.raw.signal)
  return c.json(await responde())
}

export function emFluxo(responde: () => Promise<unknown>, sinal?: AbortSignal, pingMs = 20_000): Response {
  const cod = new TextEncoder()
  let ping: ReturnType<typeof setInterval> | undefined
  let fechado = false
  const corpo = new ReadableStream<Uint8Array>({
    start(ctl) {
      const manda = (t: string) => {
        if (!fechado) ctl.enqueue(cod.encode(t))
      }
      manda(': aberto\n\n')
      ping = setInterval(() => manda(': ping\n\n'), pingMs)
      sinal?.addEventListener('abort', () => clearInterval(ping), { once: true })
      responde()
        .then((r) => manda(`event: message\ndata: ${JSON.stringify(r)}\n\n`))
        .catch(() =>
          manda(
            `event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32603, message: 'internal error while replying' } })}\n\n`,
          ),
        )
        .finally(() => {
          clearInterval(ping)
          if (fechado) return
          fechado = true
          ctl.close()
        })
    },
    cancel() {
      fechado = true
      clearInterval(ping)
    },
  })
  return new Response(corpo, {
    headers: {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache, no-transform',
      'x-accel-buffering': 'no',
    },
  })
}

type Api = (metodo: string, caminho: string, corpo?: unknown) => Promise<{ status: number; dados: unknown }>

const obj = (props: Record<string, unknown>, required: string[] = []) => ({ properties: props, required })
const str = (description: string) => ({ type: 'string', description })
const WS = { workspace: str('workspace name or id; empty: the first one') }

interface MensagemApi {
  id: string
  autorTipo: string
  autorId: string | null
  texto: string
  partes: { tipo: string; aprovacaoId?: string; propostaId?: string; titulo?: string; texto?: string }[]
  criadoEm: number
}
interface AgenteApi {
  id: string
  nome: string
  funcao: string
  estado: string
  provedor: string
  modelo: string
  arquivado?: boolean
  pausado?: boolean
}

export function catalogoDaPessoa(api: Api, nomeDaPessoa: string): CatalogoMcp {
  const pega = async <T>(metodo: string, caminho: string, corpo?: unknown): Promise<T> => {
    const r = await api(metodo, caminho, corpo)
    if (r.status >= 400) {
      const e = r.dados as { erro?: string } | null
      throw new Error(e?.erro ?? `a API respondeu ${r.status}`)
    }
    return r.dados as T
  }
  const workspace = async (ref: unknown) => {
    const conta = await pega<{ workspaces: { id: string; nome: string; ajustes?: { fuso?: string } }[] }>(
      'GET',
      '/api/account',
    )
    const r = String(ref ?? '')
      .trim()
      .toLowerCase()
    const w = r ? conta.workspaces.find((x) => x.id === r || x.nome.toLowerCase() === r) : conta.workspaces[0]
    if (!w)
      throw new Error(`there is no such workspace. Yours: ${conta.workspaces.map((x) => x.nome).join(', ')}`)
    return w
  }
  const agente = async (ws: string, ref: unknown) => {
    const lista = await pega<AgenteApi[]>('GET', `/api/w/${ws}/agents`)
    const r = String(ref ?? '')
      .replace(/^@/, '')
      .trim()
      .toLowerCase()
    const a = lista.find((x) => !x.arquivado && (x.id === r || x.nome.toLowerCase() === r))
    if (!a)
      throw new Error(
        `there is no agent "${ref}". Agents: ${lista
          .filter((x) => !x.arquivado)
          .map((x) => x.nome)
          .join(', ')}`,
      )
    return a
  }
  const descreve = (m: MensagemApi, nomes: Map<string, string>, fuso = '') => {
    const quem =
      m.autorTipo === 'person'
        ? (nomes.get(m.autorId ?? '') ?? 'pessoa')
        : (nomes.get(m.autorId ?? '') ?? m.autorTipo)
    const extras = m.partes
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
    return `${timezoneHour(m.criadoEm, fuso)} ${quem}: ${m.texto}${extras ? ` ${extras}` : ''}`
  }
  const nomesDo = async (ws: string) => {
    const p = await pega<{ agentes: AgenteApi[]; membros: { id: string; nome: string }[] }>(
      'GET',
      `/api/w/${ws}`,
    )
    return new Map([...p.agentes, ...p.membros].map((x) => [x.id, x.nome]))
  }

  const ferramentas: (FerramentaMcp & { faz: (a: Record<string, unknown>) => Promise<string> })[] = [
    {
      nome: 'ver_workspaces',
      descricao: "Lists this person's workspaces in broto.chat.",
      parametros: obj({}),
      faz: async () => {
        const c = await pega<{ workspaces: { id: string; nome: string }[] }>('GET', '/api/account')
        return c.workspaces.map((w) => `- ${w.nome} (${w.id})`).join('\n') || 'No workspaces.'
      },
    },
    {
      nome: 'ver_time',
      descricao:
        "Shows a workspace's team: agents (role, state, brain), people, approvals and proposals waiting.",
      parametros: obj(WS),
      faz: async (a) => {
        const w = await workspace(a.workspace)
        const p = await pega<{
          agentes: AgenteApi[]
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
      nome: 'conversar',
      descricao:
        "Sends a message to an agent, in this person's direct conversation with it, and waits for the reply (up to esperar_segundos). If it asks for approval, the reply shows the id to decide with decidir_aprovacao.",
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
        const ag = await agente(w.id, a.agente)
        const conv = await pega<{ id: string }>('POST', `/api/w/${w.id}/agents/${ag.id}/conversation`)
        const minha = await pega<MensagemApi>('POST', `/api/w/${w.id}/conversations/${conv.id}/messages`, {
          texto: String(a.mensagem ?? ''),
        })
        const limite = Date.now() + Math.min(600, Number(a.esperar_segundos) || 120) * 1000
        const nomes = await nomesDo(w.id)
        let ultimaMudanca = Date.now()
        let vistas = 0
        while (Date.now() < limite) {
          await new Promise((r) => setTimeout(r, 1500))
          const ms = (
            await pega<MensagemApi[]>('GET', `/api/w/${w.id}/conversations/${conv.id}/messages`)
          ).filter((m) => m.criadoEm >= minha.criadoEm && m.id !== minha.id && m.autorTipo !== 'person')
          if (ms.length !== vistas) {
            vistas = ms.length
            ultimaMudanca = Date.now()
          }
          const agora = (await pega<AgenteApi[]>('GET', `/api/w/${w.id}/agents`)).find((x) => x.id === ag.id)
          const parado = !agora || ['idle', 'waiting', 'failed', 'sleeping'].includes(agora.estado)
          if (ms.length && parado && Date.now() - ultimaMudanca > 2000)
            return ms.map((m) => descreve(m, nomes, w.ajustes?.fuso)).join('\n')
        }
        return `${ag.nome} is still working. Read later with ler_conversa.`
      },
    },
    {
      nome: 'ler_conversa',
      descricao: "Reads the latest messages of this person's direct conversation with an agent.",
      parametros: obj({ agente: str('agent name'), limite: { type: 'number' }, ...WS }, ['agente']),
      faz: async (a) => {
        const w = await workspace(a.workspace)
        const ag = await agente(w.id, a.agente)
        const conv = await pega<{ id: string }>('POST', `/api/w/${w.id}/agents/${ag.id}/conversation`)
        const ms = await pega<MensagemApi[]>('GET', `/api/w/${w.id}/conversations/${conv.id}/messages`)
        const nomes = await nomesDo(w.id)
        return (
          ms
            .slice(-Math.min(80, Number(a.limite) || 20))
            .map((m) => descreve(m, nomes, w.ajustes?.fuso))
            .join('\n') || 'Conversa vazia.'
        )
      },
    },
    {
      nome: 'decidir_aprovacao',
      descricao:
        "Approves or declines an agent's request for ok (the id shows in the conversation or in ver_time).",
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
        await pega('POST', `/api/w/${w.id}/approvals/${String(a.aprovacao)}`, {
          decisao: a.decisao === 'aprovar' ? 'approved' : 'declined',
        })
        return a.decisao === 'aprovar' ? 'Aprovado. O agente segue.' : 'Recusado.'
      },
    },
    {
      nome: 'decidir_proposta',
      descricao:
        'Applies or declines a change proposal from the main agent (the id shows in the conversation or in ver_time).',
      parametros: obj(
        { proposta: str('proposal id'), decisao: { type: 'string', enum: ['aplicar', 'recusar'] }, ...WS },
        ['proposta', 'decisao'],
      ),
      faz: async (a) => {
        const w = await workspace(a.workspace)
        const r = await pega<{ estado: string }>(
          'POST',
          `/api/w/${w.id}/proposals/${String(a.proposta)}/${a.decisao === 'aplicar' ? 'apply' : 'reject'}`,
        )
        return `Proposta ${r.estado}.`
      },
    },
    {
      nome: 'historico_de_mudancas',
      descricao: 'The latest configuration changes in the workspace (by people and agents).',
      parametros: obj(WS),
      faz: async (a) => {
        const w = await workspace(a.workspace)
        const ms = await pega<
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
    instrucoes: `You enter broto.chat as ${nomeDaPessoa}: talk to their agents (conversar), read the conversations and decide approvals and proposals. Everything you do shows up as done by them. Start with ver_time.`,
    ferramentas,
    chama: async (nome, args) => {
      const f = ferramentas.find((x) => x.nome === nome)
      if (!f) return { texto: `there is no ${nome}`, erro: true }
      return { texto: await f.faz(args) }
    },
  }
}
