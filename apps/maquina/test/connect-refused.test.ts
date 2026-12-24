import { afterAll, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { MACHINE_REFUSED_EXIT_CODE } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import type { ServerWebSocket } from 'bun'
import { connectMachine } from '../src/connect'

const root = temporaryFolder('maquina-recusada-')
afterAll(() => rmSync(root, { recursive: true, force: true }))

function serverThat(onOpen: (ws: ServerWebSocket<unknown>, connection: number) => void) {
  let connections = 0
  const server = Bun.serve({
    port: 0,
    fetch(req, s) {
      return s.upgrade(req) ? undefined : new Response('x', { status: 400 })
    },
    websocket: {
      open(ws) {
        connections++
        onOpen(ws, connections)
      },
      message() {},
    },
  })
  return {
    address: `http://localhost:${server.port}`,
    connections: () => connections,
    close: () => server.stop(true),
  }
}

const remove = (ws: ServerWebSocket<unknown>) => {
  ws.send(JSON.stringify({ t: 'tchau', motivo: 'removida' }))
  ws.close(4001, 'removida')
}

async function countRefusals(onOpen: (ws: ServerWebSocket<unknown>, connection: number) => void) {
  const s = serverThat(onOpen)
  let refusals = 0
  const m = connectMachine({ servidor: s.address, token: 'bm_x', raiz: root, recusada: () => refusals++ })
  await Bun.sleep(1_500)
  m.para()
  s.close()
  return { refusals, connections: s.connections() }
}

test('token refused: the machine reports the refusal once and does not reconnect', async () => {
  const r = await countRefusals((ws) => ws.close(4001, 'token recusado'))
  expect(r).toEqual({ refusals: 1, connections: 1 })
})

test('machine removed on the server: reports the refusal once and does not reconnect', async () => {
  expect(await countRefusals(remove)).toEqual({ refusals: 1, connections: 1 })
})

test('ordinary drop: reconnects and reports no refusal', async () => {
  const r = await countRefusals((ws, connection) => {
    if (connection === 1) ws.close(1011, 'reiniciou')
  })
  expect(r).toEqual({ refusals: 0, connections: 2 })
})

test('the program exits with its own code when the server refuses access', async () => {
  const s = serverThat((ws) => ws.close(4001, 'token recusado'))
  const p = Bun.spawn(
    [process.execPath, join(import.meta.dir, '../src/main.ts'), '--servidor', s.address, '--raiz', root],
    { env: { ...process.env, BROTO_TOKEN: 'bm_x' }, stdout: 'ignore', stderr: 'ignore' },
  )
  const code = await p.exited
  s.close()
  expect(code).toBe(MACHINE_REFUSED_EXIT_CODE)
}, 30_000)
