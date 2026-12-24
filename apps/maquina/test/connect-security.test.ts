import { afterAll, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { temporaryFolder } from '@broto/types/temporary'
import { connectMachine } from '../src/connect'

const root = temporaryFolder('maquina-seguranca-')
afterAll(() => rmSync(root, { recursive: true, force: true }))

test('token refused (4001): the machine stops and does not try to connect again', async () => {
  let connections = 0
  const server = Bun.serve({
    port: 0,
    fetch(req, s) {
      return s.upgrade(req) ? undefined : new Response('x', { status: 400 })
    },
    websocket: {
      open(ws) {
        connections++
        ws.close(4001, 'token')
      },
      message() {},
    },
  })
  const notices: string[] = []
  const m = connectMachine({
    servidor: `http://localhost:${server.port}`,
    token: 'bm_x',
    raiz: root,
    log: (a) => notices.push(a),
  })
  await Bun.sleep(2_000)
  m.para()
  server.stop(true)
  expect(connections).toBe(1)
  expect(notices).toContain("the server refused this machine's token")
})

test('ordinary drop (no 4001): the machine tries again', async () => {
  let connections = 0
  const server = Bun.serve({
    port: 0,
    fetch(req, s) {
      return s.upgrade(req) ? undefined : new Response('x', { status: 400 })
    },
    websocket: {
      open(ws) {
        connections++
        if (connections === 1) ws.close(1011, 'reiniciou')
      },
      message() {},
    },
  })
  const m = connectMachine({ servidor: `http://localhost:${server.port}`, token: 'bm_x', raiz: root })
  for (let i = 0; i < 100 && connections < 2; i++) await Bun.sleep(20)
  m.para()
  server.stop(true)
  expect(connections).toBe(2)
})

test("on the person's computer the agent neither lists nor reads their downloads", async () => {
  const responses: { id: string; ok: boolean; erro?: string }[] = []
  const server = Bun.serve({
    port: 0,
    fetch(req, s) {
      return s.upgrade(req) ? undefined : new Response('x', { status: 400 })
    },
    websocket: {
      message(ws, msg) {
        const m = JSON.parse(String(msg))
        if (m.t === 'ola') {
          ws.send(JSON.stringify({ t: 'pede', id: '1', ordem: { tipo: 'baixados', agente: 'ana' } }))
          ws.send(
            JSON.stringify({
              t: 'pede',
              id: '2',
              ordem: { tipo: 'baixado', agente: 'ana', nome: 'extrato.pdf' },
            }),
          )
        }
        if (m.t === 'resposta') responses.push(m)
      },
    },
  })
  const m = connectMachine({
    servidor: `http://localhost:${server.port}`,
    token: 'bm_x',
    raiz: root,
    computador: true,
  })
  for (let i = 0; i < 200 && responses.length < 2; i++) await Bun.sleep(20)
  m.para()
  server.stop(true)
  expect(responses.map((r) => r.ok)).toEqual([false, false])
  for (const r of responses) expect(r.erro).toContain("person's folder")
})
