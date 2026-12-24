import { afterAll, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { temporaryFolder } from '@broto/types/temporary'
import { connectMachine } from '../src/connect'

const root = temporaryFolder('maquina-sono-')
afterAll(() => rmSync(root, { recursive: true, force: true }))

/** Servidor falso que conta as conexões e, se `pong`, responde ao ping. */
async function scenario(pong: boolean) {
  let olas = 0
  const server = Bun.serve({
    port: 0,
    fetch(req, s) {
      return s.upgrade(req) ? undefined : new Response('x', { status: 400 })
    },
    websocket: {
      message(ws, msg) {
        const m = JSON.parse(String(msg))
        if (m.t === 'ola') olas++
        if (m.t === 'ping' && pong) ws.send(JSON.stringify({ t: 'pong', n: m.n }))
      },
    },
  })
  let now = 0
  let batida: () => void = () => {}
  const m = connectMachine({
    servidor: `http://localhost:${server.port}`,
    token: 't',
    raiz: root,
    relogioDoSono: {
      agora: () => now,
      agenda: (f) => {
        batida = f
        return { para: () => {} }
      },
    },
  })
  for (let i = 0; i < 100 && olas < 1; i++) await Bun.sleep(20)
  // o relógio pula 40 s de uma vez, como quando o sistema segura o processo
  now += 45_000
  batida()
  await Bun.sleep(pong ? 600 : 6_500)
  m.para()
  server.stop(true)
  return olas
}

test('clock jumped and the server answered the ping: the connection stays (commands do not drop)', async () => {
  expect(await scenario(true)).toBe(1)
})

test('clock jumped and the server did not answer: reconnects', async () => {
  expect(await scenario(false)).toBe(2)
}, 15_000)
