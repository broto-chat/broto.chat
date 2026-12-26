import { afterAll, expect, test } from 'bun:test'
import { existsSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { temporaryFolder } from '@broto/types/temporary'
import { connectMachine } from '../src/connect'

const root = temporaryFolder('maquina-voltar-')
afterAll(() => rmSync(root, { recursive: true, force: true }))

type Resp = { ok: boolean; erro?: string; dados?: any }

/** Sobe um servidor falso, manda as ordens em sequência (cada uma espera a anterior) e devolve as respostas. */
async function exec(orders: ((r: Resp[]) => unknown)[]): Promise<Resp[]> {
  const responses: Resp[] = []
  const server = Bun.serve({
    port: 0,
    fetch(req, s) {
      return s.upgrade(req) ? undefined : new Response('x', { status: 400 })
    },
    websocket: {
      message(ws, msg) {
        const m = JSON.parse(String(msg))
        const send = (i: number) =>
          ws.send(JSON.stringify({ t: 'pede', id: String(i), ordem: orders[i]?.(responses) }))
        if (m.t === 'ola') send(0)
        else if (m.t === 'resposta') {
          const i = Number(m.id)
          responses[i] = m
          if (i + 1 < orders.length) send(i + 1)
        }
      },
    },
  })
  const m = connectMachine({ servidor: `http://localhost:${server.port}`, token: 't', raiz: root })
  for (let i = 0; i < 400 && responses.filter(Boolean).length < orders.length; i++) await Bun.sleep(50)
  m.para()
  server.stop(true)
  return responses
}

const R = (agent: string, action: string, id?: string) => ({
  tipo: 'retratos',
  agente: agent,
  acao: action,
  id,
})

test('lists, shows what changes, restores and checks the disk; deleting empties the list', async () => {
  const folder = join(root, 'agentes', 'ana')
  const r = await exec([
    () => ({ tipo: 'exec', agente: 'ana', comando: 'echo um > a.txt' }),
    () => ({ tipo: 'exec', agente: 'ana', comando: 'echo dois > a.txt; echo novo > b.txt' }),
    () => R('ana', 'listar'),
    (x) => R('ana', 'mudancas', x[2]?.dados.retratos[0].id),
    (x) => R('ana', 'voltar', x[2]?.dados.retratos[0].id),
    () => R('ana', 'apagar'),
    () => R('ana', 'listar'),
  ])
  expect(r[2]?.dados.retratos.length).toBe(1)
  expect(r[3]?.dados.criados).toContain('a.txt')
  expect(r[4]?.dados.ok).toBe(true)
  expect(JSON.stringify(r[4]?.dados.removidos)).toContain('a.txt')
  // o disco: os dois arquivos sumiram da pasta do agente
  expect(existsSync(join(folder, 'a.txt'))).toBe(false)
  expect(existsSync(join(folder, 'b.txt'))).toBe(false)
  expect(r[5]?.dados.ok).toBe(true)
  expect(r[6]?.dados.retratos).toEqual([])
})

test('malformed or nonexistent id returns an error without bringing the machine down', async () => {
  const bad = ['../x', 'a:b', '..', 'refs/retratos/x', '9999999999999-abcdef', '']
  const orders: (() => unknown)[] = [() => ({ tipo: 'exec', agente: 'bia', comando: 'echo oi > x.txt' })]
  for (const id of bad) {
    orders.push(
      () => R('bia', 'mudancas', id),
      () => R('bia', 'voltar', id),
    )
  }
  orders.push(() => R('bia', 'listar'))
  const r = await exec(orders)
  for (let i = 1; i <= bad.length * 2; i++) {
    const d = r[i]?.dados
    expect(d?.erro ?? d?.ok === false).toBeTruthy()
    expect(d?.ok === true).toBe(false)
  }
  // a máquina segue de pé e a pasta não foi mexida
  expect(r[bad.length * 2 + 1]?.dados.retratos.length).toBe(1)
  expect(existsSync(join(root, 'agentes', 'bia', 'x.txt'))).toBe(true)
})

test('restoring while an execution is running is refused without touching anything; once it finishes, it works', async () => {
  const folder = join(root, 'agentes', 'cai')
  const orders: ((r: Resp[]) => unknown)[] = []
  const responses: Resp[] = []
  // 0: um exec rápido só para existir um retrato
  orders.push(() => ({ tipo: 'exec', agente: 'cai', comando: 'echo base > base.txt' }))
  orders.push(() => R('cai', 'listar'))
  const server = Bun.serve({
    port: 0,
    fetch(req, s) {
      return s.upgrade(req) ? undefined : new Response('x', { status: 400 })
    },
    websocket: {
      message(ws, msg) {
        const m = JSON.parse(String(msg))
        const send = (id: string, order: unknown) => ws.send(JSON.stringify({ t: 'pede', id, ordem: order }))
        if (m.t === 'ola') send('0', orders[0]?.(responses))
        else if (m.t === 'resposta') {
          responses[Number(m.id) || 0] = m
          if (m.id === '0') send('1', orders[1]?.(responses))
          else if (m.id === '1') {
            const id = m.dados.retratos[0].id
            // exec longo e, logo depois, um voltar: tem que ser recusado
            send('lento', { tipo: 'exec', agente: 'cai', comando: 'sleep 2; echo tarde > tarde.txt' })
            setTimeout(() => send('recusa', R('cai', 'voltar', id)), 600)
            ;(globalThis as any).__id = id
          } else if (m.id === 'recusa') (globalThis as any).__recusa = m
          else if (m.id === 'lento') {
            send('depois', R('cai', 'voltar', (globalThis as any).__id))
          } else if (m.id === 'depois') (globalThis as any).__depois = m
        }
      },
    },
  })
  const g = globalThis as any
  g.__recusa = g.__depois = undefined
  const mq = connectMachine({ servidor: `http://localhost:${server.port}`, token: 't', raiz: root })
  for (let i = 0; i < 400 && !g.__depois; i++) await Bun.sleep(50)
  mq.para()
  server.stop(true)
  expect(g.__recusa?.dados.ok).toBe(false)
  expect(String(g.__recusa?.dados.erro)).toContain('execution is running')
  // terminada a execução o voltar funciona e tira o arquivo que ela criou
  expect(g.__depois?.dados.ok).toBe(true)
  expect(existsSync(join(folder, 'tarde.txt'))).toBe(false)
}, 30_000)
