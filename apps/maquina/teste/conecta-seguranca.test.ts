import { afterAll, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { conectaMaquina } from '../src/conecta'

const raiz = pastaTemporaria('maquina-seguranca-')
afterAll(() => rmSync(raiz, { recursive: true, force: true }))

test('token refused (4001): the machine stops and does not try to connect again', async () => {
  let conexoes = 0
  const server = Bun.serve({
    port: 0,
    fetch(req, s) {
      return s.upgrade(req) ? undefined : new Response('x', { status: 400 })
    },
    websocket: {
      open(ws) {
        conexoes++
        ws.close(4001, 'token')
      },
      message() {},
    },
  })
  const avisos: string[] = []
  const m = conectaMaquina({
    servidor: `http://localhost:${server.port}`,
    token: 'bm_x',
    raiz,
    log: (a) => avisos.push(a),
  })
  await Bun.sleep(2_000)
  m.para()
  server.stop(true)
  expect(conexoes).toBe(1)
  expect(avisos).toContain("the server refused this machine's token")
})

test('ordinary drop (no 4001): the machine tries again', async () => {
  let conexoes = 0
  const server = Bun.serve({
    port: 0,
    fetch(req, s) {
      return s.upgrade(req) ? undefined : new Response('x', { status: 400 })
    },
    websocket: {
      open(ws) {
        conexoes++
        if (conexoes === 1) ws.close(1011, 'reiniciou')
      },
      message() {},
    },
  })
  const m = conectaMaquina({ servidor: `http://localhost:${server.port}`, token: 'bm_x', raiz })
  for (let i = 0; i < 100 && conexoes < 2; i++) await Bun.sleep(20)
  m.para()
  server.stop(true)
  expect(conexoes).toBe(2)
})

test("on the person's computer the agent neither lists nor reads their downloads", async () => {
  const respostas: { id: string; ok: boolean; erro?: string }[] = []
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
        if (m.t === 'resposta') respostas.push(m)
      },
    },
  })
  const m = conectaMaquina({
    servidor: `http://localhost:${server.port}`,
    token: 'bm_x',
    raiz,
    computador: true,
  })
  for (let i = 0; i < 200 && respostas.length < 2; i++) await Bun.sleep(20)
  m.para()
  server.stop(true)
  expect(respostas.map((r) => r.ok)).toEqual([false, false])
  for (const r of respostas) expect(r.erro).toContain("person's folder")
})
