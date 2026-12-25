import { expect, test } from 'bun:test'
import { temporaryFolder } from '@broto/types/temporary'
import { connectMachine } from './connect'

test('a refused access stops the connector and reports it once', async () => {
  let attempts = 0
  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch: (req, s) => (s.upgrade(req, { data: undefined }) ? undefined : new Response('', { status: 404 })),
    websocket: {
      open(ws) {
        attempts++
        ws.close(4001, 'refused')
      },
      message() {},
    },
  })
  let reports = 0
  const { promise, resolve } = Promise.withResolvers<void>()
  const machine = connectMachine({
    servidor: `http://127.0.0.1:${server.port}`,
    token: 'old',
    raiz: temporaryFolder('broto-refused-'),
    recusado: () => {
      reports++
      resolve()
    },
  })
  await promise
  await Bun.sleep(800)
  machine.para()
  server.stop(true)
  expect(attempts).toBe(1)
  expect(reports).toBe(1)
})
