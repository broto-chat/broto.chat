import { describe, expect, test } from 'bun:test'
import {
  avisoDeHardware,
  descobreRuntimes,
  estimaRamGb,
  lerContextoLocal,
  orcamentoDeContexto,
  testaCapacidade,
} from './runtimesLocais'

const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status })
const GB = 1024 ** 3

describe('runtimes locais', () => {
  test('discovers only who answers and only reads the list', async () => {
    const urls: string[] = []
    const rs = await descobreRuntimes({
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
    const rs = await descobreRuntimes({
      ms: 50,
      busca: (_u, init) =>
        new Promise((_, rej) => init?.signal?.addEventListener('abort', () => rej(new Error('x')))),
    })
    expect(rs).toEqual([])
    expect(Date.now() - t).toBeLessThan(1000)
  })

  test('hardware warning from the RAM read', () => {
    expect(estimaRamGb('qwen2.5:7b')).toBe(5.2)
    expect(estimaRamGb('modelo-sem-tamanho')).toBeUndefined()
    expect(avisoDeHardware('llama3:70b', 16 * GB)).toContain('16 GB')
    expect(avisoDeHardware('llama3:8b', 16 * GB)).toBeUndefined()
  })

  test('capability label comes from the tool test', async () => {
    const chama = (message: unknown) => async () => json({ choices: [{ message }] })
    const boa = chama({
      tool_calls: [{ function: { name: 'say_hello', arguments: '{"nome":"teste"}' } }],
    })
    expect(await testaCapacidade('http://x/v1', 'm', { busca: boa })).toBe('bom_com_ferramentas')
    expect(await testaCapacidade('http://x/v1', 'm', { busca: chama({ content: 'oi' }) })).toBe('so_conversa')
    expect(
      await testaCapacidade('http://x/v1', 'm', {
        busca: async () => {
          throw new Error('caiu')
        },
      }),
    ).toBe('nao_testado')
  })
})

describe('contexto de modelo local', () => {
  const resp =
    (corpo: unknown, ok = true) =>
    async () =>
      ({ ok, json: async () => corpo }) as unknown as Response

  test('reads num_ctx from the Modelfile', async () => {
    const n = await lerContextoLocal('http://127.0.0.1:11434/v1', 'x', {
      busca: resp({ parameters: 'stop "a"\nnum_ctx                        8192' }),
    })
    expect(n).toBe(8192)
  })

  test('without num_ctx the low Ollama default applies', async () => {
    expect(await lerContextoLocal('http://h', 'x', { busca: resp({ parameters: 'stop "a"' }) })).toBe(4096)
  })

  test('runtime without /api/show or with a failure: undefined', async () => {
    expect(await lerContextoLocal('http://h', 'x', { busca: resp({}, false) })).toBeUndefined()
    const cai = async () => {
      throw new Error('off')
    }
    expect(await lerContextoLocal('http://h', 'x', { busca: cai })).toBeUndefined()
  })

  test('budget grows with context and has a floor and a ceiling', () => {
    expect(orcamentoDeContexto(4096)).toBe(5018)
    expect(orcamentoDeContexto(512)).toBe(1500)
    expect(orcamentoDeContexto(131072)).toBe(12000)
    expect(orcamentoDeContexto(0)).toBe(12000)
  })
})
