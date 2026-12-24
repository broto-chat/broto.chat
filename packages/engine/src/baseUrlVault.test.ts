/**
 * #1018: o OPENAI_BASE_URL do cofre/workspace passa por buscaSegura. Rede interna só com
 * liberação de quem administra o servidor. Sem rede: o fetch é trocado.
 */

import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { Engine } from './engine'
import type { RequestRecord } from './history'
import type { NetworkOptions } from './safeDestination'

const folders: string[] = []
const fetchOriginal = globalThis.fetch
afterEach(() => {
  globalThis.fetch = fetchOriginal
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

function prepare(
  vault: string | undefined,
  network: (b: string) => NetworkOptions,
  environment?: string,
  withFallback = false,
) {
  const dataDir = temporaryFolder('broto-base-url-')
  folders.push(dataDir)
  const db = new Db()
  const p = db.createPerson('ana@b.c', 'Ana', 'x')
  const w = db.createWorkspace('Time', p.id)
  const engine = new Engine({
    db,
    dataDir,
    avisa: () => {},
    chave: (_ws, name) =>
      name === 'OPENAI_BASE_URL' ? (vault ?? (withFallback ? environment : undefined)) : undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    redeContasIa: network,
    ...(environment ? { openaiBase: environment } : {}),
  })
  const agent = db.createAgent(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'openai',
    modelo: 'x',
    acessos: {},
    responsavelId: p.id,
  })
  return { motor: engine, agente: agent }
}

const request: RequestRecord = {
  sistema: 's',
  turnos: [{ papel: 'usuario', texto: 'oi' }],
  ferramentas: [],
  modelo: 'x',
  esforco: 'low',
  pasta: '/tmp',
}

const ok = () =>
  new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }], usage: {} }), {
    headers: { 'content-type': 'application/json' },
  })

describe('vault OPENAI_BASE_URL', () => {
  test('a literal internal IP is refused and nothing is sent', async () => {
    let called = false
    globalThis.fetch = (async () => {
      called = true
      return ok()
    }) as unknown as typeof fetch
    const { motor, agente } = prepare('http://10.0.0.5:8080/v1', () => ({ excecoes: [] }))
    await expect(motor.provider(agente).responde(request)).rejects.toThrow(/internal network/)
    expect(called).toBe(false)
  })

  test('a name that resolves to an internal IP is refused', async () => {
    const { motor, agente } = prepare('http://interno.exemplo/v1', () => ({
      excecoes: [],
      resolver: async () => ['192.168.1.9'],
    }))
    await expect(motor.provider(agente).responde(request)).rejects.toThrow(/internal network/)
  })

  test('a redirect to an internal network is refused', async () => {
    globalThis.fetch = (async () =>
      new Response(null, {
        status: 302,
        headers: { location: 'http://169.254.169.254/' },
      })) as unknown as typeof fetch
    const { motor, agente } = prepare('http://publico.exemplo/v1', () => ({
      excecoes: [],
      resolver: async (h) => (h === 'publico.exemplo' ? ['93.184.216.34'] : ['169.254.169.254']),
    }))
    await expect(motor.provider(agente).responde(request)).rejects.toThrow(/internal network/)
  })

  test('admin exception allows the host', async () => {
    globalThis.fetch = (async () => ok()) as unknown as typeof fetch
    const { motor, agente } = prepare('http://10.0.0.5:8080/v1', () => ({ excecoes: ['10.0.0.5:8080'] }))
    const r = await motor.provider(agente).responde(request)
    expect(r.texto).toBe('ok')
  })

  test('server environment address (admin) skips the check', async () => {
    globalThis.fetch = (async () => ok()) as unknown as typeof fetch
    const { motor, agente } = prepare(undefined, () => ({ excecoes: [] }), 'http://localhost:1234/v1')
    const r = await motor.provider(agente).responde(request)
    expect(r.texto).toBe('ok')
  })

  test('as in the app: empty vault and filled environment, admin localhost works', async () => {
    globalThis.fetch = (async () => ok()) as unknown as typeof fetch
    const { motor, agente } = prepare(undefined, () => ({ excecoes: [] }), 'http://localhost:1234/v1', true)
    const r = await motor.provider(agente).responde(request)
    expect(r.texto).toBe('ok')
  })

  test('the same value coming from the workspace vault is refused', async () => {
    let called = false
    globalThis.fetch = (async () => {
      called = true
      return ok()
    }) as unknown as typeof fetch
    const { motor, agente } = prepare('http://localhost:1234/v1', () => ({ excecoes: [] }))
    await expect(motor.provider(agente).responde(request)).rejects.toThrow(/internal network/)
    expect(called).toBe(false)
  })
})
