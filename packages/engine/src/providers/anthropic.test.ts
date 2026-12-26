import { afterEach, describe, expect, test } from 'bun:test'
import type { RequestRecord } from '../history'
import { isTransient } from '../repeat'
import { anthropic } from './anthropic'

const realFetch = globalThis.fetch
afterEach(() => {
  globalThis.fetch = realFetch
})

async function sentBody(over: Partial<RequestRecord>) {
  let body: { max_tokens: number; output_config?: { effort: string } } = { max_tokens: 0 }
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    body = JSON.parse(String(init.body))
    return Response.json({ content: [] })
  }) as unknown as typeof fetch
  await anthropic('k').responde({
    sistema: 's',
    turnos: [{ papel: 'usuario', texto: 'oi' }],
    ferramentas: [],
    modelo: 'claude-sonnet-5-5',
    pasta: '.',
    esforco: 'medium',
    ...over,
  })
  return body
}

describe('Anthropic request', () => {
  test.each(['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-4-8'])(
    '%s receives the effort of the agent',
    async (model) => {
      expect((await sentBody({ modelo: model, esforco: 'high' })).output_config).toEqual({ effort: 'high' })
    },
  )

  test.each(['claude-haiku-4-5', 'claude-sonnet-4-5', 'claude-opus-4-1-20250805', 'claude-opus-4-20250514'])(
    '%s does not take effort, so none is sent',
    async (model) => {
      expect((await sentBody({ modelo: model })).output_config).toBeUndefined()
    },
  )

  test('a light call asks for low effort', async () => {
    expect((await sentBody({ esforco: 'high', leve: true })).output_config).toEqual({ effort: 'low' })
  })

  test('the token ceiling leaves room for the reasoning', async () => {
    expect((await sentBody({ esforco: 'low' })).max_tokens).toBe(8000)
    expect((await sentBody({ esforco: 'medium' })).max_tokens).toBe(8000)
    expect((await sentBody({ esforco: 'high' })).max_tokens).toBe(16_000)
  })
})

test('a long refusal keeps a vault value whole, so it can be masked before the cut', async () => {
  const secret = 'S3nh4-do-homolog-bem-comprida'
  globalThis.fetch = (async () =>
    new Response(`${'x'.repeat(1992)}${secret} fim`, { status: 401 })) as unknown as typeof fetch
  const error = await anthropic('k')
    .responde({
      sistema: 's',
      turnos: [],
      ferramentas: [],
      modelo: 'claude-sonnet-5-5',
      pasta: '.',
      esforco: 'medium',
    })
    .catch((e) => e)
  const safe = error.masked((t: string) => t.replaceAll(secret, '••••'))
  expect(safe.bruto).not.toContain(secret.slice(0, 6))
})

test('a long refusal that is not about the account comes out short and masked before the cut', async () => {
  const secret = 'S3nh4-do-homolog-bem-comprida'
  globalThis.fetch = (async () =>
    new Response(`${'x'.repeat(292)}${secret} ${'y'.repeat(5000)} 503 unavailable`, {
      status: 400,
    })) as unknown as typeof fetch
  const error = await anthropic('k')
    .responde({
      sistema: 's',
      turnos: [],
      ferramentas: [],
      modelo: 'claude-sonnet-5-5',
      pasta: '.',
      esforco: 'medium',
    })
    .catch((e) => e)
  expect(error.message.length).toBeLessThan(340)
  expect(isTransient(error)).toBe(false)
  const safe = error.masked((t: string) => t.replaceAll(secret, '••••'))
  expect(safe.message.length).toBeLessThan(340)
  expect(safe.message).not.toContain(secret.slice(0, 6))
})
