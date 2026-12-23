import { describe, expect, test } from 'bun:test'
import type { Embeddings } from './indiceMemoria'
import { EmbeddingsOllama, enderecoLocal, MemoriaVetorial } from './memoriaVetorial'

/** vetor de 3 eixos: café, código, viagem */
const falso = (chamadas: string[] = []): Embeddings => ({
  async vetoriza(t) {
    chamadas.push(t)
    const x = t.toLowerCase()
    return [
      x.includes('café') || x.includes('bebida') ? 1 : 0,
      x.includes('código') ? 1 : 0,
      x.includes('viagem') ? 1 : 0.01,
    ]
  },
})

describe('MemoriaVetorial', () => {
  const l = [
    { id: 'a', texto: 'Gosta de café sem açúcar' },
    { id: 'b', texto: 'Revisar código antes do deploy' },
    { id: 'c', texto: 'Planeja viagem em março' },
  ]

  test('finds by similarity, with no word in common', async () => {
    const mv = new MemoriaVetorial(falso())
    expect(await mv.busca(l, 'qual bebida ela prefere?')).toEqual(['a'])
  })

  test('reuses vectors already computed', async () => {
    const chamadas: string[] = []
    const mv = new MemoriaVetorial(falso(chamadas))
    await mv.busca(l, 'bebida')
    const antes = chamadas.length
    await mv.busca(l, 'bebida')
    expect(chamadas.length - antes).toBe(1) // só a consulta
  })

  test('a model failure returns null (textual fallback)', async () => {
    const mv = new MemoriaVetorial({
      async vetoriza() {
        throw new Error('fetch failed')
      },
    })
    expect(await mv.busca(l, 'café')).toBeNull()
  })
})

describe('EmbeddingsOllama', () => {
  test('reads the vector and a status error becomes an exception', async () => {
    let url = ''
    const ok = new EmbeddingsOllama('http://localhost:11434/', 'm', 1000, (async (u: string) => {
      url = u
      return new Response(JSON.stringify({ embeddings: [[1, 2]] }))
    }) as unknown as typeof fetch)
    expect(await ok.vetoriza('x')).toEqual([1, 2])
    expect(url).toBe('http://localhost:11434/api/embed')
    const ruim = new EmbeddingsOllama(
      'http://localhost:11434',
      'm',
      1000,
      (async () => new Response('no', { status: 404 })) as unknown as typeof fetch,
    )
    await expect(ruim.vetoriza('x')).rejects.toThrow('404')
  })
})

test('enderecoLocal', () => {
  for (const u of [
    'http://localhost:11434',
    'http://127.0.0.1:1',
    'http://192.168.0.5',
    'http://10.1.2.3',
    'http://[::1]:1',
  ]) {
    expect(enderecoLocal(u)).toBe(true)
  }
  for (const u of ['https://api.exemplo.com', 'http://8.8.8.8', 'lixo']) expect(enderecoLocal(u)).toBe(false)
})

test('does not follow a redirect when calling the local address', async () => {
  let init: RequestInit | undefined
  const e = new EmbeddingsOllama('http://localhost:11434', 'm', 1000, (async (_u: string, i: RequestInit) => {
    init = i
    return new Response(JSON.stringify({ embeddings: [[1]] }))
  }) as unknown as typeof fetch)
  await e.vetoriza('x')
  expect(init?.redirect).toBe('error')
})
