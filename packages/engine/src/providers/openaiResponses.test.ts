import { afterEach, describe, expect, test } from 'bun:test'
import type { RequestRecord, Turn } from '../history'
import { openai } from './openai'

type Sent = { model?: string; input?: unknown[]; [key: string]: unknown }
const sent: { url: string; body: Sent }[] = []

function network(...replies: (object | Response)[]) {
  sent.length = 0
  return {
    resolver: async () => ['93.184.216.34'],
    fetch: async (url: string | URL | Request, init?: RequestInit) => {
      sent.push({ url: String(url), body: JSON.parse(String(init?.body)) })
      const reply = replies.shift() ?? {}
      return reply instanceof Response ? reply : Response.json(reply)
    },
  }
}

const reasoning = { type: 'reasoning', id: 'rs_1', summary: [], encrypted_content: 'xyz' }
const functionCall = {
  type: 'function_call',
  id: 'fc_1',
  call_id: 'call_1',
  name: 'ler_arquivo',
  arguments: '{"caminho":"a.txt"}',
}
const answer = {
  type: 'message',
  id: 'msg_1',
  role: 'assistant',
  content: [{ type: 'output_text', text: ' pronto ' }],
}

const request: RequestRecord = {
  sistema: 'você é o Teo',
  turnos: [{ papel: 'usuario', texto: 'leia' }],
  ferramentas: [{ nome: 'ler_arquivo', descricao: 'Reads.', parametros: { type: 'object', properties: {} } }],
  modelo: 'gpt-6.2-sol',
  pasta: '.',
  esforco: 'high',
}

const official = (net: ReturnType<typeof network>) => openai('https://api.openai.com/v1', 'k', { rede: net })

afterEach(() => {
  sent.length = 0
})

describe('official OpenAI account (Responses API)', () => {
  test('sends the request in the Responses format and reads the tool call', async () => {
    const r = await official(
      network({ output: [reasoning, functionCall], usage: { input_tokens: 9, output_tokens: 4 } }),
    ).responde(request)
    expect(sent[0]?.url).toBe('https://api.openai.com/v1/responses')
    expect(sent[0]?.body).toEqual({
      model: 'gpt-6.2-sol',
      instructions: 'você é o Teo',
      input: [{ role: 'user', content: 'leia' }],
      store: false,
      reasoning: { effort: 'high' },
      tools: [
        {
          type: 'function',
          name: 'ler_arquivo',
          description: 'Reads.',
          parameters: { type: 'object', properties: {} },
          strict: false,
        },
      ],
    })
    expect(r.chamadas).toEqual([{ id: 'call_1', nome: 'ler_arquivo', argumentos: { caminho: 'a.txt' } }])
    expect(r.uso).toEqual({ entrada: 9, saida: 4 })
  })

  test('sends back the reasoning with the tool result and reads the answer', async () => {
    const provider = official(network({ output: [reasoning, functionCall] }, { output: [answer] }))
    const first = await provider.responde(request)
    const turns: Turn[] = [
      ...request.turnos,
      { papel: 'assistente', texto: first.texto, chamadas: first.chamadas, replay: first.replay },
      {
        papel: 'ferramenta',
        resultados: [{ chamadaId: 'call_1', nome: 'ler_arquivo', conteudo: 'olá', imagem: 'AAA' }],
      },
    ]
    const second = await provider.responde({ ...request, turnos: turns })
    expect(sent[1]?.body.input).toEqual([
      { role: 'user', content: 'leia' },
      reasoning,
      functionCall,
      { type: 'function_call_output', call_id: 'call_1', output: 'olá' },
      { role: 'user', content: [{ type: 'input_image', image_url: 'data:image/png;base64,AAA' }] },
    ])
    expect(second.texto).toBe('pronto')
  })

  const history: Turn[] = [
    { papel: 'usuario', texto: 'leia' },
    {
      papel: 'assistente',
      texto: 'vou ler',
      chamadas: [{ id: 'toolu_1', nome: 'ler_arquivo', argumentos: { caminho: 'a.txt' } }],
    },
    { papel: 'ferramenta', resultados: [{ chamadaId: 'toolu_1', nome: 'ler_arquivo', conteudo: 'olá' }] },
  ]
  const rebuilt = [
    { role: 'user', content: 'leia' },
    { role: 'assistant', content: 'vou ler' },
    { type: 'function_call', call_id: 'toolu_1', name: 'ler_arquivo', arguments: '{"caminho":"a.txt"}' },
    { type: 'function_call_output', call_id: 'toolu_1', output: 'olá' },
  ]

  test('history written by another brain is rebuilt from text and calls', async () => {
    await official(network({ output: [answer] })).responde({ ...request, turnos: history })
    expect(sent[0]?.body.input).toEqual(rebuilt)
  })

  test('drops reasoning that the account refuses and tries again once', async () => {
    const turns = history.map((t) =>
      t.papel === 'assistente' ? { ...t, replay: { model: 'gpt-6.2-sol', items: [reasoning] } } : t,
    )
    const refused = new Response('{"error":{"code":"invalid_encrypted_content"}}', { status: 400 })
    const r = await official(network(refused, { output: [answer] })).responde({ ...request, turnos: turns })
    expect(sent.length).toBe(2)
    expect(sent[1]?.body.input).toEqual(rebuilt)
    expect(r.texto).toBe('pronto')
  })

  test('reasoning from another model is not replayed', async () => {
    const turns = history.map((t) =>
      t.papel === 'assistente' ? { ...t, replay: { model: 'gpt-6-luna', items: [reasoning] } } : t,
    )
    await official(network({ output: [answer] })).responde({ ...request, turnos: turns })
    expect(sent[0]?.body.input).toEqual(rebuilt)
  })

  test('a failed response is an error, not an empty answer', async () => {
    await expect(
      official(network({ status: 'failed', error: { message: 'boom' }, output: [] })).responde(request),
    ).rejects.toThrow('boom')
  })

  test.each([
    ['gpt-5', 'gpt-6.2-sol'],
    ['gpt-5-mini', 'gpt-6.1-terra'],
    ['gpt-5-2025-08-07', 'gpt-6.2-sol'],
    ['gpt-5-nano', 'gpt-6-luna'],
    ['gpt-5-pro', 'gpt-6.2-sol'],
  ])('%s was shut down: the error names %s and nothing is sent', async (old, replacement) => {
    await expect(official(network()).responde({ ...request, modelo: old })).rejects.toThrow(replacement)
    expect(sent.length).toBe(0)
  })

  test('a compatible address stays on Chat Completions, even with an old model name', async () => {
    const net = network({ choices: [{ message: { content: 'oi' } }] })
    await openai('https://nuvem.exemplo/v1', 'k', { rede: net }).responde({ ...request, modelo: 'gpt-5' })
    expect(sent[0]?.url).toBe('https://nuvem.exemplo/v1/chat/completions')
    expect(sent[0]?.body.model).toBe('gpt-5')
  })
})
