import type { Chamada, DefinicaoFerramenta } from '../../historico'

export const NATIVAS_DO_CLI = [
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

export interface PonteAberta {
  url: string
  token: string
  rastro: Chamada[]
  fecha: () => void
}

export type RespostaDoCaso = string | { casa?: string; depoisDe?: string; resposta: string }[]

export type RespostasDoCaso = Record<string, RespostaDoCaso>

export function respostaDe(
  respostas: RespostasDoCaso | undefined,
  nome: string,
  argumentos: unknown,
  anteriores: Chamada[] = [],
): string {
  const r = respostas?.[nome]
  if (r === undefined) return 'ok'
  if (typeof r === 'string') return r
  const texto = JSON.stringify(argumentos ?? {})
  const jaFeitas = anteriores.map((c) => `${c.nome} ${JSON.stringify(c.argumentos ?? {})}`)
  const casa = (padrao: string, alvo: string) => new RegExp(padrao, 'i').test(alvo)
  const achada = r.find(
    (x) =>
      (!x.casa || casa(x.casa, texto)) &&
      (!x.depoisDe || jaFeitas.some((f) => casa(x.depoisDe as string, f))),
  )
  return achada?.resposta ?? 'ok'
}

export function textosDasRespostas(respostas: RespostasDoCaso | undefined): [string, string][] {
  return Object.entries(respostas ?? {}).flatMap(([n, r]): [string, string][] =>
    typeof r === 'string' ? [[n, r]] : r.map((x): [string, string] => [n, x.resposta]),
  )
}

export type AbrePonte = (
  ferramentas: DefinicaoFerramenta[],
  respostas?: RespostasDoCaso,
) => Promise<PonteAberta> | PonteAberta

interface PedidoMcp {
  jsonrpc?: string
  id?: string | number | null
  method?: string
  params?: Record<string, unknown>
}

const VERSOES = ['2025-06-18', '2025-03-26', '2024-11-05']

export function servidorDoCaso(ferramentas: DefinicaoFerramenta[], respostas: RespostasDoCaso = {}) {
  const rastro: Chamada[] = []
  const um = (p: PedidoMcp) => {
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
          serverInfo: { name: 'broto', version: '0.1.0' },
        })
      }
      case 'ping':
        return ok({})
      case 'tools/list':
        return ok({
          tools: ferramentas.map((f) => ({
            name: f.nome,
            description: f.descricao,
            inputSchema: { type: 'object', properties: {}, ...f.parametros },
          })),
        })
      case 'tools/call': {
        const nome = String(p.params?.name ?? '')
        if (!ferramentas.some((f) => f.nome === nome)) return erro(-32602, `ferramenta desconhecida: ${nome}`)
        const argumentos = (p.params?.arguments as Record<string, unknown> | undefined) ?? {}
        const texto = respostaDe(respostas, nome, argumentos, rastro)
        rastro.push({ id: `c${rastro.length + 1}`, nome, argumentos })
        return ok({
          content: [{ type: 'text', text: texto }],
          isError: false,
        })
      }
      default:
        return erro(-32601, `método desconhecido: ${p.method}`)
    }
  }
  const responde = (corpo: unknown): unknown => {
    const lista = (Array.isArray(corpo) ? corpo : [corpo]) as PedidoMcp[]
    const respostasMcp = lista.filter((p) => p.id !== undefined).map(um)
    if (!respostasMcp.length) return null
    return Array.isArray(corpo) ? respostasMcp : respostasMcp[0]
  }
  return { rastro, responde }
}

export interface Servidor {
  port?: number
  stop: (forca?: boolean) => unknown
}

export type Serve = (o: {
  hostname: string
  port: number
  fetch: (pedido: Request) => Response | Promise<Response>
}) => Servidor

export function abrePonteLocal(o: { serve?: Serve; token?: () => string } = {}): AbrePonte {
  const serve: Serve = o.serve ?? ((x) => Bun.serve(x))
  const geraToken = o.token ?? (() => crypto.randomUUID())
  return (ferramentas, respostas) => {
    const token = geraToken()
    const caso = servidorDoCaso(ferramentas, respostas)
    const servidor = serve({
      hostname: '127.0.0.1',
      port: 0,
      async fetch(pedido) {
        if (pedido.headers.get('authorization') !== `Bearer ${token}`)
          return Response.json(
            { jsonrpc: '2.0', id: null, error: { code: -32001, message: 'token inválido' } },
            { status: 401 },
          )
        if (pedido.method === 'DELETE') return new Response(null, { status: 200 })
        if (pedido.method !== 'POST') return new Response('Use POST.', { status: 405 })
        let corpo: unknown
        try {
          corpo = await pedido.json()
        } catch {
          return Response.json(
            { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON inválido' } },
            { status: 400 },
          )
        }
        const r = caso.responde(corpo)
        return r === null ? new Response(null, { status: 202 }) : Response.json(r)
      },
    })
    return {
      url: `http://127.0.0.1:${servidor.port}/mcp`,
      token,
      rastro: caso.rastro,
      fecha: () => {
        servidor.stop(true)
      },
    }
  }
}
