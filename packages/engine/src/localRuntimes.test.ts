import { describe, expect, test } from 'bun:test'
import {
  contextBudget,
  discoverRuntimes,
  estimateRamGb,
  hardwareNotice,
  readLocalContext,
  testCapacity,
} from './localRuntimes'

const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status })
const GB = 1024 ** 3

describe('runtimes locais', () => {
  test('discovers only who answers and only reads the list', async () => {
    const urls: string[] = []
    const rs = await discoverRuntimes({
      ramBytes: 16 * GB,
      busca: async (url, init) => {
        urls.push(`${init?.method ?? 'GET'} ${url} ${init?.redirect} ${init?.body ?? 'sem corpo'}`)
        if (url.includes(':11434')) return json({ data: [{ id: 'llama3.1:8b' }, { id: 'x' }] })
        throw new Error('recusou')
      },
    })
    expect(rs).toHaveLength(1)
    expect(rs[0]?.nome).toBe('Ollama')
    expect(rs[0]?.modelos.map((m) => m.id)).toEqual(['llama3.1:8b', 'x'])
    expect(urls.every((u) => u.startsWith('GET http://127.0.0.1:'))).toBe(true)
    expect(urls).toHaveLength(2)
    expect(urls.every((u) => u.endsWith(' error sem corpo'))).toBe(true)
  })

  test('a slow probe is cut off by the timeout', async () => {
    const t = Date.now()
    const rs = await discoverRuntimes({
      ms: 50,
      busca: (_u, init) =>
        new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('x')))),
    })
    expect(rs).toEqual([])
    expect(Date.now() - t).toBeLessThan(1000)
  })

  test('hardware warning from the RAM read', () => {
    expect(estimateRamGb('qwen2.5:7b')).toBe(5.2)
    expect(estimateRamGb('modelo-sem-tamanho')).toBeUndefined()
    expect(hardwareNotice('llama3:70b', 16 * GB)).toContain('16 GB')
    expect(hardwareNotice('llama3:8b', 16 * GB)).toBeUndefined()
  })

  test('capability label comes from the tool test', async () => {
    const call = (message: unknown) => async () => json({ choices: [{ message }] })
    const good = call({
      tool_calls: [{ function: { name: 'say_hello', arguments: '{"nome":"teste"}' } }],
    })
    expect(await testCapacity('http://x/v1', 'm', { busca: good })).toBe('bom_com_ferramentas')
    expect(await testCapacity('http://x/v1', 'm', { busca: call({ content: 'oi' }) })).toBe('so_conversa')
    expect(
      await testCapacity('http://x/v1', 'm', {
        busca: async () => {
          throw new Error('caiu')
        },
      }),
    ).toBe('nao_testado')
  })
})

describe('contexto de modelo local', () => {
  const response =
    (body: unknown, ok = true) =>
    async () =>
      ({ ok, json: async () => body }) as unknown as Response

  test('reads num_ctx from the Modelfile', async () => {
    const n = await readLocalContext('http://127.0.0.1:11434/v1', 'x', {
      busca: response({ parameters: 'stop "a"\nnum_ctx                        8192' }),
    })
    expect(n).toBe(8192)
  })

  test('without num_ctx the low Ollama default applies', async () => {
    expect(await readLocalContext('http://h', 'x', { busca: response({ parameters: 'stop "a"' }) })).toBe(
      4096,
    )
  })

  test('runtime without /api/show or with a failure: undefined', async () => {
    expect(await readLocalContext('http://h', 'x', { busca: response({}, false) })).toBeUndefined()
    const fall = async () => {
      throw new Error('off')
    }
    expect(await readLocalContext('http://h', 'x', { busca: fall })).toBeUndefined()
  })

  test('budget grows with context and has a floor and a ceiling', () => {
    expect(contextBudget(4096)).toBe(5018)
    expect(contextBudget(512)).toBe(1500)
    expect(contextBudget(131072)).toBe(12000)
    expect(contextBudget(0)).toBe(12000)
  })
})
