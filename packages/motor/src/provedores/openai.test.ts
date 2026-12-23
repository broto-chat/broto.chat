import { afterAll, describe, expect, test } from 'bun:test'
import { openai } from './openai'

const pedido = {
  sistema: 's',
  turnos: [{ papel: 'usuario' as const, texto: 'oi' }],
  ferramentas: [],
  modelo: 'llama3',
  pasta: '.',
  esforco: 'medium' as const,
}

let corpo = ''
const servidor = Bun.serve({
  port: 0,
  async fetch(req) {
    const u = new URL(req.url)
    if (u.pathname === '/ok/chat/completions') {
      corpo = await req.text()
      return Response.json({
        choices: [{ message: { content: ' oi ' } }],
        usage: { prompt_tokens: 5, completion_tokens: 2 },
      })
    }
    if (u.pathname === '/desvio/chat/completions') {
      return new Response(null, {
        status: 302,
        headers: { location: 'http://169.254.169.254/latest/meta-data' },
      })
    }
    return new Response('model "llama3" not found, try pulling it first', { status: 404 })
  },
})
afterAll(() => servidor.stop(true))
const url = `http://localhost:${servidor.port}`

describe('OpenAI-compatible provider', () => {
  test('mede o uso em tokens', async () => {
    const r = await openai(`${url}/ok`, undefined, { local: true }).responde(pedido)
    expect(r.texto).toBe('oi')
    expect(r.uso).toEqual({ entrada: 5, saida: 2 })
    expect(JSON.parse(corpo).model).toBe('llama3')
  })

  test('local: a model not downloaded becomes a clear message', async () => {
    await expect(openai(`${url}/x`, undefined, { local: true }).responde(pedido)).rejects.toThrow(
      'is not downloaded',
    )
  })

  test('local: a redirect to another host is refused', async () => {
    await expect(openai(`${url}/desvio`, undefined, { local: true }).responde(pedido)).rejects.toThrow(
      'did not respond',
    )
  })

  test('local: runtime offline vira mensagem clara', async () => {
    servidor.stop(true)
    await expect(openai(url, undefined, { local: true }).responde(pedido)).rejects.toThrow('did not respond')
  })

  test('with a checked network, a host resolving to an internal IP is refused before connecting (#1017)', async () => {
    let chamou = false
    const rede = {
      resolver: async () => ['10.0.0.5'],
      fetch: async () => {
        chamou = true
        return new Response('{}')
      },
    }
    await expect(openai('https://nuvem.exemplo/v1', 'k', { rede }).responde(pedido)).rejects.toThrow(
      /internal network/,
    )
    expect(chamou).toBe(false)
  })

  test('with a checked network, a redirect to metadata is refused', async () => {
    const visto: string[] = []
    const rede = {
      resolver: async (h: string) => (h === 'meta.exemplo' ? ['169.254.169.254'] : ['93.184.216.34']),
      fetch: async (u: string) => {
        visto.push(u)
        return new Response(null, { status: 302, headers: { location: 'https://meta.exemplo/x' } })
      },
    }
    await expect(openai('https://nuvem.exemplo/v1', 'k', { rede }).responde(pedido)).rejects.toThrow(
      /internal network/,
    )
    expect(visto.length).toBe(1)
  })
})
