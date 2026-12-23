import { afterAll, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { conectaMaquina } from '../src/conecta'

const raiz = pastaTemporaria('maquina-retrato-')
afterAll(() => rmSync(raiz, { recursive: true, force: true }))

test('a command in the agent folder returns with the snapshot id, at most one every 30 s', async () => {
  const respostas: Record<string, { ok: boolean; dados?: { retrato?: string; saida: string } }> = {}
  let aviso: (() => void) | null = null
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
          respostas[m.id] = m
          if (respostas.a && respostas.b) aviso?.()
        }
      },
    },
  })
  const pronto = new Promise<void>((r) => {
    aviso = r
  })
  const m = conectaMaquina({ servidor: `http://localhost:${server.port}`, token: 't', raiz })
  await Promise.race([pronto, Bun.sleep(15_000)])
  m.para()
  server.stop(true)
  expect(respostas.a?.ok).toBe(true)
  expect(respostas.a?.dados?.retrato).toMatch(/^[0-9]{13}-[0-9a-f]{6}$/)
  expect(respostas.b?.ok).toBe(true)
  expect(respostas.b?.dados?.retrato).toBeUndefined()
})
