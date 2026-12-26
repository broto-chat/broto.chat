import { afterAll, describe, expect, test } from 'bun:test'
import { openai } from './openai'

const request = {
  sistema: 's',
  turnos: [{ papel: 'usuario' as const, texto: 'oi' }],
  ferramentas: [],
  modelo: 'llama3',
  pasta: '.',
  esforco: 'medium' as const,
}

let body = ''
const server = Bun.serve({
  port: 0,
  async fetch(req) {
    const u = new URL(req.url)
    if (u.pathname === '/ok/chat/completions') {
      body = await req.text()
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
afterAll(() => server.stop(true))
const url = `http://localhost:${server.port}`

describe('OpenAI-compatible provider', () => {
  test('mede o uso em tokens', async () => {
    const r = await openai(`${url}/ok`, undefined, { local: true }).responde(request)
    expect(r.texto).toBe('oi')
    expect(r.uso).toEqual({ entrada: 5, saida: 2 })
    expect(JSON.parse(body).model).toBe('llama3')
  })

  test('local: a model not downloaded becomes a clear message', async () => {
    await expect(openai(`${url}/x`, undefined, { local: true }).responde(request)).rejects.toThrow(
      'is not downloaded',
    )
  })

  test('local: a redirect to another host is refused', async () => {
    await expect(openai(`${url}/desvio`, undefined, { local: true }).responde(request)).rejects.toThrow(
      'did not respond',
    )
  })

  test('local: runtime offline vira mensagem clara', async () => {
    server.stop(true)
    await expect(openai(url, undefined, { local: true }).responde(request)).rejects.toThrow('did not respond')
  })

  test('with a checked network, a host resolving to an internal IP is refused before connecting (#1017)', async () => {
    let called = false
    const network = {
      resolver: async () => ['10.0.0.5'],
      fetch: async () => {
        called = true
        return new Response('{}')
      },
    }
    await expect(
      openai('https://nuvem.exemplo/v1', 'k', { rede: network }).responde(request),
    ).rejects.toThrow(/internal network/)
    expect(called).toBe(false)
  })

  test('with a checked network, a redirect to metadata is refused', async () => {
    const seen: string[] = []
    const network = {
      resolver: async (h: string) => (h === 'meta.exemplo' ? ['169.254.169.254'] : ['93.184.216.34']),
      fetch: async (u: string) => {
        seen.push(u)
        return new Response(null, { status: 302, headers: { location: 'https://meta.exemplo/x' } })
      },
    }
    await expect(
      openai('https://nuvem.exemplo/v1', 'k', { rede: network }).responde(request),
    ).rejects.toThrow(/internal network/)
    expect(seen.length).toBe(1)
  })
})

test('a long refusal from a compatible provider comes out short and masked before the cut', async () => {
  const secret = 'S3nh4-do-homolog-bem-comprida'
  const long = Bun.serve({
    port: 0,
    fetch: () => new Response(`${'x'.repeat(292)}${secret} ${'y'.repeat(5000)} END_OF_BODY`, { status: 400 }),
  })
  const error = await openai(`http://localhost:${long.port}`, undefined, { local: true })
    .responde(request)
    .catch((e) => e)
  long.stop(true)
  const safe = error.masked((t: string) => t.replaceAll(secret, '••••'))
  expect(safe.message.length).toBeLessThan(360)
  expect(safe.message).not.toContain(secret.slice(0, 6))
  expect(safe.message).not.toContain('END_OF_BODY')
})
