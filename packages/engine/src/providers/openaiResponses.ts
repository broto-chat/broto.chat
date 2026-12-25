import type { Call, RequestRecord, ResponseRecord, Turn } from '../history'

export function isFromOpenAi(base: string) {
  let host: string
  try {
    host = new URL(base).hostname
  } catch {
    return false
  }
  return host === 'openai.com' || host.endsWith('.openai.com')
}

type OutputItem = {
  type: string
  call_id?: string
  name?: string
  arguments?: string
  content?: { type: string; text?: string; refusal?: string }[]
}

export type ResponsesReply = {
  status?: string
  error?: { message?: string } | null
  incomplete_details?: { reason?: string } | null
  output?: OutputItem[]
  usage?: { input_tokens: number; output_tokens: number }
}

const reasons = (model: string) => /^(gpt-([5-9]|\d{2})|o\d)/.test(model)

export function responsesBody(p: RequestRecord, replay: boolean): Record<string, unknown> {
  return {
    model: p.modelo,
    instructions: p.sistema,
    input: toInput(p.turnos, p.modelo, replay),
    store: false,
    ...(reasons(p.modelo) ? { reasoning: { effort: p.leve ? 'low' : p.esforco } } : {}),
    ...(p.ferramentas.length
      ? {
          tools: p.ferramentas.map((f) => ({
            type: 'function',
            name: f.nome,
            description: f.descricao,
            parameters: f.parametros,
            strict: false,
          })),
        }
      : {}),
  }
}

export const hasReplay = (p: RequestRecord) =>
  p.turnos.some((t) => t.papel === 'assistente' && t.replay?.model === p.modelo)

export function readResponses(d: ResponsesReply, model: string): ResponseRecord {
  if (d.status === 'failed') throw new Error(`OpenAI: ${d.error?.message ?? 'the response failed'}`)
  const output = d.output ?? []
  const text = output
    .filter((i) => i.type === 'message')
    .flatMap((i) => i.content ?? [])
    .map((c) => c.text ?? c.refusal ?? '')
    .join('')
  const calls: Call[] = output
    .filter((i) => i.type === 'function_call')
    .map((i) => ({ id: i.call_id ?? '', nome: i.name ?? '', ...readArguments(i.arguments ?? '') }))
  const incomplete = d.status === 'incomplete'
  const cut = incomplete && (d.incomplete_details?.reason ?? 'max_output_tokens') === 'max_output_tokens'
  return {
    texto: text.trim(),
    chamadas: calls,
    uso: { entrada: d.usage?.input_tokens ?? 0, saida: d.usage?.output_tokens ?? 0 },
    ...(cut ? { cut: true as const } : {}),
    ...(incomplete && !cut ? { stopped: true as const } : {}),
    ...(calls.length && !incomplete && !calls.some((c) => c.invalid)
      ? { replay: { model, items: output } }
      : {}),
  }
}

export function readArguments(s: string): Pick<Call, 'argumentos' | 'invalid'> {
  if (!s.trim()) return { argumentos: {} }
  try {
    const v = JSON.parse(s)
    if (v && typeof v === 'object' && !Array.isArray(v)) return { argumentos: v }
  } catch {}
  return { argumentos: {}, invalid: true }
}

function toInput(turns: Turn[], model: string, replay: boolean) {
  const out: unknown[] = []
  for (const t of turns) {
    if (t.papel === 'usuario') out.push({ role: 'user', content: t.texto })
    else if (t.papel === 'assistente') {
      if (replay && t.replay?.model === model) {
        out.push(...t.replay.items)
        continue
      }
      if (t.texto) out.push({ role: 'assistant', content: t.texto })
      for (const c of t.chamadas)
        out.push({
          type: 'function_call',
          call_id: c.id,
          name: c.nome,
          arguments: JSON.stringify(c.argumentos),
        })
    } else {
      for (const r of t.resultados)
        out.push({ type: 'function_call_output', call_id: r.chamadaId, output: r.conteudo })
      const photos = t.resultados.filter((r) => r.imagem)
      if (photos.length)
        out.push({
          role: 'user',
          content: photos.map((r) => ({
            type: 'input_image',
            image_url: `data:${r.imagemTipo ?? 'image/png'};base64,${r.imagem}`,
          })),
        })
    }
  }
  return out
}
