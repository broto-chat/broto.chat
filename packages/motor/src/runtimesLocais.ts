import { totalmem } from 'node:os'
import type { WorkspaceLanguage } from '@broto/tipos'
import { tradutorRaiz } from './catalogos/raiz'

export const RUNTIMES_CONHECIDOS = [
  { nome: 'Ollama', base: 'http://127.0.0.1:11434/v1' },
  { nome: 'LM Studio', base: 'http://127.0.0.1:1234/v1' },
] as const

export type Capacidade = 'bom_com_ferramentas' | 'so_conversa' | 'nao_testado'

export type ModeloLocal = {
  id: string
  ramGb?: number
  aviso?: string
}

export type RuntimeLocal = { nome: string; base: string; modelos: ModeloLocal[] }

type Busca = (url: string, init?: RequestInit) => Promise<Response>

type Opcoes = {
  busca?: Busca
  ms?: number
  ramBytes?: number
}

export function estimaRamGb(id: string): number | undefined {
  const m = /(\d{1,4}(?:[.,]\d{1,3})?)\s{0,3}b(?![a-z])/i.exec(id)
  if (!m) return undefined
  const bilhoes = Number((m[1] as string).replace(',', '.'))
  if (!Number.isFinite(bilhoes) || bilhoes <= 0) return undefined
  return Math.round((bilhoes * 0.6 + 1) * 10) / 10
}

export function avisoDeHardware(
  id: string,
  ramBytes = totalmem(),
  idioma?: WorkspaceLanguage,
): string | undefined {
  const preciso = estimaRamGb(id)
  if (preciso === undefined) return undefined
  const ramGb = ramBytes / 1024 ** 3
  if (preciso <= ramGb * 0.7) return undefined
  return tradutorRaiz(idioma).t('hardware.aviso', { preciso, ram: Math.round(ramGb) })
}

async function comLimite(busca: Busca, url: string, ms: number, init: RequestInit = {}) {
  const c = new AbortController()
  const t = setTimeout(() => c.abort(), ms)
  try {
    return await busca(url, { ...init, redirect: 'error', signal: c.signal })
  } finally {
    clearTimeout(t)
  }
}

export async function descobreRuntimes(opcoes: Opcoes = {}): Promise<RuntimeLocal[]> {
  const busca = opcoes.busca ?? fetch
  const ms = opcoes.ms ?? 800
  const ram = opcoes.ramBytes ?? totalmem()
  const achados = await Promise.all(
    RUNTIMES_CONHECIDOS.map(async (r): Promise<RuntimeLocal | null> => {
      try {
        const resp = await comLimite(busca, `${r.base}/models`, ms)
        if (!resp.ok) return null
        const d = (await resp.json()) as { data?: { id?: unknown }[] }
        const modelos = (d.data ?? [])
          .map((x) => x.id)
          .filter((id): id is string => typeof id === 'string' && id.length > 0)
          .map((id): ModeloLocal => {
            const ramGb = estimaRamGb(id)
            const aviso = avisoDeHardware(id, ram)
            return { id, ...(ramGb !== undefined ? { ramGb } : {}), ...(aviso ? { aviso } : {}) }
          })
        return { nome: r.nome, base: r.base, modelos }
      } catch {
        return null
      }
    }),
  )
  return achados.filter((x): x is RuntimeLocal => x !== null)
}

export async function testaCapacidade(
  base: string,
  modelo: string,
  opcoes: Opcoes = {},
): Promise<Capacidade> {
  const busca = opcoes.busca ?? fetch
  const corpo = {
    model: modelo,
    messages: [{ role: 'user', content: 'Use the say_hello tool with name "test".' }],
    tools: [
      {
        type: 'function',
        function: {
          name: 'say_hello',
          description: 'Says hello. Has no effect.',
          parameters: {
            type: 'object',
            properties: { nome: { type: 'string' } },
            required: ['nome'],
          },
        },
      },
    ],
  }
  try {
    const resp = await comLimite(busca, `${base.replace(/\/$/, '')}/chat/completions`, opcoes.ms ?? 60_000, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(corpo),
    })
    if (!resp.ok) return 'nao_testado'
    const d = (await resp.json()) as {
      choices?: { message?: { tool_calls?: { function?: { name?: string; arguments?: string } }[] } }[]
    }
    const c = d.choices?.[0]?.message?.tool_calls?.[0]?.function
    if (c?.name !== 'say_hello') return 'so_conversa'
    try {
      const a = JSON.parse(c.arguments ?? '{}') as { nome?: unknown }
      return typeof a.nome === 'string' ? 'bom_com_ferramentas' : 'so_conversa'
    } catch {
      return 'so_conversa'
    }
  } catch {
    return 'nao_testado'
  }
}

export async function lerContextoLocal(
  base: string,
  modelo: string,
  opcoes: Opcoes = {},
): Promise<number | undefined> {
  const busca = opcoes.busca ?? fetch
  const origem = base.replace(/\/v1\/?$/, '').replace(/\/$/, '')
  try {
    const resp = await comLimite(busca, `${origem}/api/show`, opcoes.ms ?? 2000, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: modelo }),
    })
    if (!resp.ok) return undefined
    const d = (await resp.json()) as { parameters?: unknown }
    const m = typeof d.parameters === 'string' ? /^\s*num_ctx\s+(\d+)/m.exec(d.parameters) : null
    return m ? Number(m[1]) : PADRAO_OLLAMA_CTX
  } catch {
    return undefined
  }
}

export const PADRAO_OLLAMA_CTX = 4096

export function orcamentoDeContexto(tokens: number, padrao = 12_000): number {
  if (!Number.isFinite(tokens) || tokens <= 0) return padrao
  return Math.max(1500, Math.min(padrao, Math.round(tokens * 3.5 * 0.35)))
}
