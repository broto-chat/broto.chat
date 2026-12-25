import { afterAll, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { temporaryFolder } from '@broto/types/temporary'
import { connectMachine } from '../src/connect'

const root = temporaryFolder('maquina-retrato-')
afterAll(() => rmSync(root, { recursive: true, force: true }))

test('a command in the agent folder returns with the snapshot id, at most one every 30 s', async () => {
  const responses: Record<string, { ok: boolean; dados?: { retrato?: string; saida: string } }> = {}
  let notice: (() => void) | null = null
  const server = Bun.serve({
    port: 0,
    fetch(req, s) {
      return s.upgrade(req) ? undefined : new Response('x', { status: 400 })
    },
    websocket: {
      message(ws, msg) {
        const m = JSON.parse(String(msg))
        if (m.t === 'ola') {
          for (const id of ['a', 'b'])
            ws.send(
              JSON.stringify({
                t: 'pede',
                id,
                ordem: { tipo: 'exec', agente: 'ana', comando: `echo oi-${id} > f${id}.txt` },
              }),
            )
        } else if (m.t === 'resposta') {
          responses[m.id] = m
          if (responses.a && responses.b) notice?.()
        }
      },
    },
  })
  const ready = new Promise<void>((r) => {
    notice = r
  })
  const m = connectMachine({ servidor: `http://localhost:${server.port}`, token: 't', raiz: root })
  await Promise.race([ready, Bun.sleep(15_000)])
  m.para()
  server.stop(true)
  expect(responses.a?.ok).toBe(true)
  expect(responses.a?.dados?.retrato).toMatch(/^[0-9]{13}-[0-9a-f]{6}$/)
  expect(responses.b?.ok).toBe(true)
  expect(responses.b?.dados?.retrato).toBeUndefined()
})
