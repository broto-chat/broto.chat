import { afterAll, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { MACHINE_REFUSED_EXIT_CODE } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import type { ServerWebSocket } from 'bun'
import { conectaMaquina } from '../src/conecta'

const raiz = temporaryFolder('maquina-recusada-')
afterAll(() => rmSync(raiz, { recursive: true, force: true }))

function servidorQue(aoAbrir: (ws: ServerWebSocket<unknown>, conexao: number) => void) {
  let conexoes = 0
  const server = Bun.serve({
    port: 0,
    fetch(req, s) {
      return s.upgrade(req) ? undefined : new Response('x', { status: 400 })
    },
    websocket: {
      open(ws) {
        conexoes++
        aoAbrir(ws, conexoes)
      },
      message() {},
    },
  })
  return {
    endereco: `http://localhost:${server.port}`,
    conexoes: () => conexoes,
    fecha: () => server.stop(true),
  }
}

const remove = (ws: ServerWebSocket<unknown>) => {
  ws.send(JSON.stringify({ t: 'tchau', motivo: 'removida' }))
  ws.close(4001, 'removida')
}

async function contaRecusas(aoAbrir: (ws: ServerWebSocket<unknown>, conexao: number) => void) {
  const s = servidorQue(aoAbrir)
  let recusas = 0
  const m = conectaMaquina({ servidor: s.endereco, token: 'bm_x', raiz, recusada: () => recusas++ })
  await Bun.sleep(1_500)
  m.para()
  s.fecha()
  return { recusas, conexoes: s.conexoes() }
}

test('token refused: the machine reports the refusal once and does not reconnect', async () => {
  expect(await contaRecusas((ws) => ws.close(4001, 'token recusado'))).toEqual({ recusas: 1, conexoes: 1 })
})

test('machine removed on the server: reports the refusal once and does not reconnect', async () => {
  expect(await contaRecusas(remove)).toEqual({ recusas: 1, conexoes: 1 })
})

test('ordinary drop: reconnects and reports no refusal', async () => {
  const r = await contaRecusas((ws, conexao) => {
    if (conexao === 1) ws.close(1011, 'reiniciou')
  })
  expect(r).toEqual({ recusas: 0, conexoes: 2 })
})

test('the program exits with its own code when the server refuses access', async () => {
  const s = servidorQue((ws) => ws.close(4001, 'token recusado'))
  const p = Bun.spawn(
    [process.execPath, join(import.meta.dir, '../src/main.ts'), '--servidor', s.endereco, '--raiz', raiz],
    { env: { ...process.env, BROTO_TOKEN: 'bm_x' }, stdout: 'ignore', stderr: 'ignore' },
  )
  const codigo = await p.exited
  s.fecha()
  expect(codigo).toBe(MACHINE_REFUSED_EXIT_CODE)
}, 30_000)
