/**
 * #1018: o OPENAI_BASE_URL do cofre/workspace passa por buscaSegura. Rede interna só com
 * liberação de quem administra o servidor. Sem rede: o fetch é trocado.
 */

import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Banco } from '@broto/db'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import type { OpcoesRede } from './destinoSeguro'
import type { Pedido } from './historico'
import { Motor } from './motor'

const pastas: string[] = []
const fetchOriginal = globalThis.fetch
afterEach(() => {
  globalThis.fetch = fetchOriginal
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
})

function prepara(
  cofre: string | undefined,
  rede: (b: string) => OpcoesRede,
  ambiente?: string,
  comFallback = false,
) {
  const dataDir = pastaTemporaria('broto-base-url-')
  pastas.push(dataDir)
  const db = new Banco()
  const p = db.criaPessoa('ana@b.c', 'Ana', 'x')
  const w = db.criaWorkspace('Time', p.id)
  const motor = new Motor({
    db,
    dataDir,
    avisa: () => {},
    chave: (_ws, nome) =>
      nome === 'OPENAI_BASE_URL' ? (cofre ?? (comFallback ? ambiente : undefined)) : undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    redeContasIa: rede,
    ...(ambiente ? { openaiBase: ambiente } : {}),
  })
  const agente = db.criaAgente(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'openai',
    modelo: 'x',
    acessos: {},
    responsavelId: p.id,
  })
  return { motor, agente }
}

const pedido: Pedido = {
  sistema: 's',
  turnos: [{ papel: 'usuario', texto: 'oi' }],
  ferramentas: [],
  modelo: 'x',
  esforco: 'baixo',
  pasta: '/tmp',
}

const ok = () =>
  new Response(JSON.stringify({ choices: [{ message: { content: 'ok' } }], usage: {} }), {
    headers: { 'content-type': 'application/json' },
  })

describe('vault OPENAI_BASE_URL', () => {
  test('a literal internal IP is refused and nothing is sent', async () => {
    let chamou = false
    globalThis.fetch = (async () => {
      chamou = true
      return ok()
    }) as unknown as typeof fetch
    const { motor, agente } = prepara('http://10.0.0.5:8080/v1', () => ({ excecoes: [] }))
    await expect(motor.provedor(agente).responde(pedido)).rejects.toThrow(/internal network/)
    expect(chamou).toBe(false)
  })

  test('a name that resolves to an internal IP is refused', async () => {
    const { motor, agente } = prepara('http://interno.exemplo/v1', () => ({
      excecoes: [],
      resolver: async () => ['192.168.1.9'],
    }))
    await expect(motor.provedor(agente).responde(pedido)).rejects.toThrow(/internal network/)
  })

  test('a redirect to an internal network is refused', async () => {
    globalThis.fetch = (async () =>
      new Response(null, {
        status: 302,
        headers: { location: 'http://169.254.169.254/' },
      })) as unknown as typeof fetch
    const { motor, agente } = prepara('http://publico.exemplo/v1', () => ({
      excecoes: [],
      resolver: async (h) => (h === 'publico.exemplo' ? ['93.184.216.34'] : ['169.254.169.254']),
    }))
    await expect(motor.provedor(agente).responde(pedido)).rejects.toThrow(/internal network/)
  })

  test('admin exception allows the host', async () => {
    globalThis.fetch = (async () => ok()) as unknown as typeof fetch
    const { motor, agente } = prepara('http://10.0.0.5:8080/v1', () => ({ excecoes: ['10.0.0.5:8080'] }))
    const r = await motor.provedor(agente).responde(pedido)
    expect(r.texto).toBe('ok')
  })

  test('server environment address (admin) skips the check', async () => {
    globalThis.fetch = (async () => ok()) as unknown as typeof fetch
    const { motor, agente } = prepara(undefined, () => ({ excecoes: [] }), 'http://localhost:1234/v1')
    const r = await motor.provedor(agente).responde(pedido)
    expect(r.texto).toBe('ok')
  })

  test('as in the app: empty vault and filled environment, admin localhost works', async () => {
    globalThis.fetch = (async () => ok()) as unknown as typeof fetch
    const { motor, agente } = prepara(undefined, () => ({ excecoes: [] }), 'http://localhost:1234/v1', true)
    const r = await motor.provedor(agente).responde(pedido)
    expect(r.texto).toBe('ok')
  })

  test('the same value coming from the workspace vault is refused', async () => {
    let chamou = false
    globalThis.fetch = (async () => {
      chamou = true
      return ok()
    }) as unknown as typeof fetch
    const { motor, agente } = prepara('http://localhost:1234/v1', () => ({ excecoes: [] }))
    await expect(motor.provedor(agente).responde(pedido)).rejects.toThrow(/internal network/)
    expect(chamou).toBe(false)
  })
})
