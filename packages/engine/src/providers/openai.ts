import { RETIRED_OPENAI_MODELS, type WorkspaceLanguage } from '@broto/types'
import { classifyHttp, ProviderError } from '../accountError'
import { coreTranslator } from '../catalogs/core'
import type { Call, Provider, RequestRecord, ResponseRecord, Turn } from '../history'
import { type NetworkOptions, safeSearch } from '../safeDestination'
import {
  hasReplay,
  isFromOpenAi,
  type ResponsesReply,
  readArguments,
  readResponses,
  responsesBody,
} from './openaiResponses'

export function openai(
  base: string,
  key?: string,
  options: { local?: boolean; rede?: NetworkOptions; idioma?: WorkspaceLanguage } = {},
): Provider {
  const { t } = coreTranslator(options.idioma)
  return {
    async responde(p: RequestRecord): Promise<ResponseRecord> {
      const responses = !options.local && isFromOpenAi(base)
      const replacement = responses ? RETIRED_OPENAI_MODELS[p.modelo] : undefined
      if (replacement) throw new Error(t('openai.retiredModel', { model: p.modelo, replacement }))
      const url = `${base.replace(/\/$/, '')}/${responses ? 'responses' : 'chat/completions'}`
      const send = (body: Record<string, unknown>) =>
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
        r = await send(responses ? responsesBody(p, true) : chatBody(p))
      } catch (e) {
        if (options.local && !p.sinal?.aborted) throw new Error(t('openai.withoutResponse', { base }))
        throw e
      }
      if (responses && r.status === 400 && hasReplay(p)) {
        const text = await r.clone().text()
        if (/encrypted|reasoning/i.test(text)) r = await send(responsesBody(p, false))
      }
      if (!r.ok) {
        const text = await r.text()
        const head = text.slice(0, 2000)
        if (
          options.local &&
          /model|not.*loaded|pull/i.test(head) &&
          /not found|not.*loaded|pull|404/i.test(`${r.status} ${head}`)
        )
          throw new Error(t('openai.naoBaixado', { modelo: p.modelo }))
        if (options.local && r.status === 404) throw new Error(t('openai.http404', { base }))
        if (!options.local) {
          const account = classifyHttp('OpenAI', r.status, text)
          if (account) throw account
        }
        throw new ProviderError(`${base} responded ${r.status}`, text)
      }
      if (responses) return readResponses((await r.json()) as ResponsesReply, p.modelo)
      return readChat((await r.json()) as ChatReply)
    },
  }
}

function chatBody(p: RequestRecord) {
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
  return body
}

type ChatReply = {
  choices: {
    finish_reason?: string | null
    message: {
      content?: string | null
      tool_calls?: { id: string; function: { name: string; arguments: string } }[]
    }
  }[]
  usage?: { prompt_tokens: number; completion_tokens: number }
}

function readChat(d: ChatReply): ResponseRecord {
  const m = d.choices[0]?.message
  const calls: Call[] = (m?.tool_calls ?? []).map((c) => ({
    id: c.id,
    nome: c.function.name,
    ...readArguments(c.function.arguments),
  }))
  return {
    texto: (m?.content ?? '').trim(),
    chamadas: calls,
    ...(d.choices[0]?.finish_reason === 'length' ? { cut: true as const } : {}),
    ...(d.choices[0]?.finish_reason === 'content_filter' ? { stopped: true as const } : {}),
    uso: { entrada: d.usage?.prompt_tokens ?? 0, saida: d.usage?.completion_tokens ?? 0 },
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
