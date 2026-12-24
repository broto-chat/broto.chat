import type { WorkspaceLanguage } from '@broto/types'
import { classifyHttp } from '../accountError'
import { coreTranslator } from '../catalogs/core'
import type { Call, Provider, RequestRecord, ResponseRecord, Turn } from '../history'
import { type NetworkOptions, safeSearch } from '../safeDestination'

export function openai(
  base: string,
  key?: string,
  options: { local?: boolean; rede?: NetworkOptions; idioma?: WorkspaceLanguage } = {},
): Provider {
  const { t } = coreTranslator(options.idioma)
  return {
    async responde(p: RequestRecord): Promise<ResponseRecord> {
      const body: Record<string, unknown> = {
        model: p.modelo,
        messages: [{ role: 'system', content: p.sistema }, ...translate(p.turnos)],
      }
      if (p.ferramentas.length) {
        body.tools = p.ferramentas.map((f) => ({
          type: 'function',
          function: { name: f.nome, description: f.descricao, parameters: f.parametros },
        }))
      }
      const url = `${base.replace(/\/$/, '')}/chat/completions`
      const send = () =>
        (options.rede ? (u: string, i: RequestInit) => safeSearch(u, i, options.rede) : fetch)(url, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            ...(key ? { authorization: `Bearer ${key}` } : {}),
          },
          body: JSON.stringify(body),
          ...(options.local ? { redirect: 'error' as const } : {}),
          ...(p.sinal ? { signal: p.sinal } : {}),
        })
      let r: Response
      try {
        r = await send()
      } catch (e) {
        if (options.local && !p.sinal?.aborted) throw new Error(t('openai.withoutResponse', { base }))
        throw e
      }
      if (!r.ok) {
        const text = (await r.text()).slice(0, 2000)
        if (
          options.local &&
          /model|not.*loaded|pull/i.test(text) &&
          /not found|not.*loaded|pull|404/i.test(`${r.status} ${text}`)
        )
          throw new Error(t('openai.naoBaixado', { modelo: p.modelo }))
        if (options.local && r.status === 404) throw new Error(t('openai.http404', { base }))
        if (!options.local) {
          const account = classifyHttp('OpenAI', r.status, text)
          if (account) throw account
        }
        throw new Error(`${base} responded ${r.status}: ${text.slice(0, 300)}`)
      }
      const d = (await r.json()) as {
        choices: {
          message: {
            content?: string | null
            tool_calls?: { id: string; function: { name: string; arguments: string } }[]
          }
        }[]
        usage?: { prompt_tokens: number; completion_tokens: number }
      }
      const m = d.choices[0]?.message
      const calls: Call[] = (m?.tool_calls ?? []).map((c) => ({
        id: c.id,
        nome: c.function.name,
        argumentos: readJson(c.function.arguments),
      }))
      return {
        texto: (m?.content ?? '').trim(),
        chamadas: calls,
        uso: { entrada: d.usage?.prompt_tokens ?? 0, saida: d.usage?.completion_tokens ?? 0 },
      }
    },
  }
}

function readJson(s: string): Record<string, unknown> {
  try {
    const v = JSON.parse(s)
    return v && typeof v === 'object' ? v : {}
  } catch {
    return {}
  }
}

function translate(turns: Turn[]) {
  const out: unknown[] = []
  for (const t of turns) {
    if (t.papel === 'usuario') out.push({ role: 'user', content: t.texto })
    else if (t.papel === 'assistente') {
      out.push({
        role: 'assistant',
        content: t.texto || null,
        ...(t.chamadas.length
          ? {
              tool_calls: t.chamadas.map((c) => ({
                id: c.id,
                type: 'function',
                function: { name: c.nome, arguments: JSON.stringify(c.argumentos) },
              })),
            }
          : {}),
      })
    } else {
      for (const r of t.resultados) out.push({ role: 'tool', tool_call_id: r.chamadaId, content: r.conteudo })
      const photos = t.resultados.filter((r) => r.imagem)
      if (photos.length)
        out.push({
          role: 'user',
          content: photos.map((r) => ({
            type: 'image_url',
            image_url: { url: `data:${r.imagemTipo ?? 'image/png'};base64,${r.imagem}` },
          })),
        })
    }
  }
  return out
}
