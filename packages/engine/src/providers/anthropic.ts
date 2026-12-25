import { classifyHttp } from '../accountError'
import type { Call, Provider, RequestRecord, ResponseRecord, Result, ToolDefinition, Turn } from '../history'

const CUT_REASONS = new Set(['max_tokens', 'model_context_window_exceeded'])

const TAKES_EFFORT = /^claude-(fable|mythos|(opus|sonnet|haiku)-5|opus-4-[5-8](?!\d)|sonnet-4-6)/

export function anthropic(key: string, base = 'https://api.anthropic.com'): Provider {
  return {
    async responde(p: RequestRecord): Promise<ResponseRecord> {
      const body = {
        model: p.modelo,
        max_tokens: p.esforco === 'high' ? 16_000 : 8000,
        ...(TAKES_EFFORT.test(p.modelo) ? { output_config: { effort: p.leve ? 'low' : p.esforco } } : {}),
        system: [{ type: 'text', text: p.sistema, cache_control: CACHE }],
        messages: lastTurnWithCache(translate(p.turnos)),
        tools: anthropicTools(p.ferramentas),
      }
      const r = await fetch(`${base}/v1/messages`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify(body),
        ...(p.sinal ? { signal: p.sinal } : {}),
      })
      if (!r.ok) {
        const text = (await r.text()).slice(0, 2000)
        throw (
          classifyHttp('Anthropic', r.status, text) ??
          new Error(`Anthropic responded ${r.status}: ${text.slice(0, 300)}`)
        )
      }
      const d = (await r.json()) as {
        stop_reason?: string | null
        content: (
          | { type: 'text'; text: string }
          | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
        )[]
        usage?: {
          input_tokens: number
          output_tokens: number
          cache_creation_input_tokens?: number
          cache_read_input_tokens?: number
        }
      }
      const calls: Call[] = []
      let text = ''
      for (const b of d.content) {
        if (b.type === 'text') text += b.text
        else if (b.type === 'tool_use') calls.push({ id: b.id, nome: b.name, argumentos: b.input })
      }
      return {
        texto: text.trim(),
        chamadas: calls,
        ...(CUT_REASONS.has(d.stop_reason ?? '') ? { cut: true as const } : {}),
        uso: { entrada: inputOf(d.usage), saida: d.usage?.output_tokens ?? 0 },
      }
    },
  }
}

export function anthropicTools(list: ToolDefinition[]) {
  const lastOne = list.findLastIndex((f) => !f.adiada)
  return list.map((f, i) => ({
    name: f.nome,
    description: f.descricao,
    input_schema: f.parametros,
    ...(f.adiada ? { defer_loading: true } : {}),
    ...(i === lastOne ? { cache_control: CACHE } : {}),
  }))
}

function contentOf(r: Result) {
  if (r.referencias?.length) return r.referencias.map((name) => ({ type: 'tool_reference', tool_name: name }))
  if (r.imagem)
    return [
      { type: 'image', source: { type: 'base64', media_type: r.imagemTipo ?? 'image/png', data: r.imagem } },
      { type: 'text', text: r.conteudo },
    ]
  return r.conteudo
}

export function translate(turns: Turn[]) {
  return turns.map((t) => {
    if (t.papel === 'usuario') return { role: 'user', content: t.texto }
    if (t.papel === 'assistente') {
      const content: unknown[] = []
      if (t.texto) content.push({ type: 'text', text: t.texto })
      for (const c of t.chamadas)
        content.push({ type: 'tool_use', id: c.id, name: c.nome, input: c.argumentos })
      return { role: 'assistant', content }
    }
    return {
      role: 'user',
      content: t.resultados.map((r) => ({
        type: 'tool_result',
        tool_use_id: r.chamadaId,
        content: contentOf(r),
        is_error: r.erro ?? false,
      })),
    }
  })
}

const CACHE = { type: 'ephemeral' } as const

export function inputOf(u?: {
  input_tokens: number
  cache_creation_input_tokens?: number
  cache_read_input_tokens?: number
}) {
  if (!u) return 0
  return Math.round(
    u.input_tokens + (u.cache_creation_input_tokens ?? 0) * 1.25 + (u.cache_read_input_tokens ?? 0) * 0.1,
  )
}

function lastTurnWithCache(msgs: ReturnType<typeof translate>) {
  const lastOne = msgs.at(-1)
  if (!lastOne) return msgs
  const blocks: Record<string, unknown>[] =
    typeof lastOne.content === 'string'
      ? [{ type: 'text', text: lastOne.content }]
      : [...(lastOne.content as Record<string, unknown>[])]
  const end = blocks.at(-1)
  if (end) blocks[blocks.length - 1] = { ...end, cache_control: CACHE }
  return [...msgs.slice(0, -1), { ...lastOne, content: blocks }]
}
