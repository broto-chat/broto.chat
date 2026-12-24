import { totalmem } from 'node:os'
import type { WorkspaceLanguage } from '@broto/types'
import { rootTranslator } from './catalogs/root'

export const KNOWN_RUNTIMES = [
  { nome: 'Ollama', base: 'http://127.0.0.1:11434/v1' },
  { nome: 'LM Studio', base: 'http://127.0.0.1:1234/v1' },
] as const

export type Capacity = 'bom_com_ferramentas' | 'so_conversa' | 'nao_testado'

export type LocalModel = {
  id: string
  ramGb?: number
  aviso?: string
}

export type RuntimeLocal = { nome: string; base: string; modelos: LocalModel[] }

type Search = (url: string, init?: RequestInit) => Promise<Response>

type Options = {
  busca?: Search
  ms?: number
  ramBytes?: number
}

export function estimateRamGb(id: string): number | undefined {
  const m = /(\d{1,4}(?:[.,]\d{1,3})?)\s{0,3}b(?![a-z])/i.exec(id)
  if (!m) return undefined
  const billions = Number((m[1] as string).replace(',', '.'))
  if (!Number.isFinite(billions) || billions <= 0) return undefined
  return Math.round((billions * 0.6 + 1) * 10) / 10
}

export function hardwareNotice(
  id: string,
  ramBytes = totalmem(),
  language?: WorkspaceLanguage,
): string | undefined {
  const precise = estimateRamGb(id)
  if (precise === undefined) return undefined
  const ramGb = ramBytes / 1024 ** 3
  if (precise <= ramGb * 0.7) return undefined
  return rootTranslator(language).t('hardware.aviso', { preciso: precise, ram: Math.round(ramGb) })
}

async function withLimit(search: Search, url: string, ms: number, init: RequestInit = {}) {
  const c = new AbortController()
  const t = setTimeout(() => c.abort(), ms)
  try {
    return await search(url, { ...init, redirect: 'error', signal: c.signal })
  } finally {
    clearTimeout(t)
  }
}

export async function discoverRuntimes(options: Options = {}): Promise<RuntimeLocal[]> {
  const search = options.busca ?? fetch
  const ms = options.ms ?? 800
  const ram = options.ramBytes ?? totalmem()
  const findings = await Promise.all(
    KNOWN_RUNTIMES.map(async (r): Promise<RuntimeLocal | null> => {
      try {
        const response = await withLimit(search, `${r.base}/models`, ms)
        if (!response.ok) return null
        const d = (await response.json()) as { data?: { id?: unknown }[] }
        const models = (d.data ?? [])
          .map((x) => x.id)
          .filter((id): id is string => typeof id === 'string' && id.length > 0)
          .map((id): LocalModel => {
            const ramGb = estimateRamGb(id)
            const notice = hardwareNotice(id, ram)
            return { id, ...(ramGb !== undefined ? { ramGb } : {}), ...(notice ? { aviso: notice } : {}) }
          })
        return { nome: r.nome, base: r.base, modelos: models }
      } catch {
        return null
      }
    }),
  )
  return findings.filter((x): x is RuntimeLocal => x !== null)
}

export async function testCapacity(base: string, model: string, options: Options = {}): Promise<Capacity> {
  const search = options.busca ?? fetch
  const body = {
    model: model,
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
    const response = await withLimit(
      search,
      `${base.replace(/\/$/, '')}/chat/completions`,
      options.ms ?? 60_000,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      },
    )
    if (!response.ok) return 'nao_testado'
    const d = (await response.json()) as {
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

export async function readLocalContext(
  base: string,
  model: string,
  options: Options = {},
): Promise<number | undefined> {
  const search = options.busca ?? fetch
  const origin = base.replace(/\/v1\/?$/, '').replace(/\/$/, '')
  try {
    const response = await withLimit(search, `${origin}/api/show`, options.ms ?? 2000, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ model: model }),
    })
    if (!response.ok) return undefined
    const d = (await response.json()) as { parameters?: unknown }
    const m = typeof d.parameters === 'string' ? /^\s*num_ctx\s+(\d+)/m.exec(d.parameters) : null
    return m ? Number(m[1]) : DEFAULT_OLLAMA_CTX
  } catch {
    return undefined
  }
}

export const DEFAULT_OLLAMA_CTX = 4096

export function contextBudget(tokens: number, defaultValue = 12_000): number {
  if (!Number.isFinite(tokens) || tokens <= 0) return defaultValue
  return Math.max(1500, Math.min(defaultValue, Math.round(tokens * 3.5 * 0.35)))
}
