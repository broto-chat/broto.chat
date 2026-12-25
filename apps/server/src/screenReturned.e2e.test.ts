import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { config } from '@broto/config'
import { Db } from '@broto/db'
import { Motor } from '@broto/engine'
import type { OfMachine, OfServer, Order } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { createApp } from './app'
import { createCipher } from './cipher'

const dir = temporaryFolder('broto-screen-returned-e2e-')
const db = new Db()
let app: ReturnType<typeof createApp>
let srv: ReturnType<typeof Bun.serve>
let base = ''
let cookie = ''

const page = { text: 'Order draft' }
const clicks: { target: string; on: string }[] = []

interface Reply {
  pessoa: { id: string }
  workspaces: { id: string }[]
  maquina: { id: string }
  token: string
}

const request = async (path: string, body?: unknown) => {
  const r = await fetch(`${base}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', cookie },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const sc = r.headers.get('set-cookie')
  if (sc) cookie = sc.split(';')[0] ?? ''
  return (await r.json()) as Reply
}

const until = async (f: () => boolean) => {
  const end = Date.now() + 8000
  while (!f()) {
    if (Date.now() > end) throw new Error('did not happen in time')
    await Bun.sleep(10)
  }
}

function answer(order: Order) {
  if (order.tipo !== 'pagina') return { png: 'iVBORw0KGgo=', largura: 1280, altura: 800 }
  if (order.acao === 'clicar') clicks.push({ target: order.alvo ?? '', on: page.text })
  return {
    feito: 'Done.',
    pagina: { url: 'https://shop.test', titulo: 'Shop', texto: page.text, links: [], campos: [] },
  }
}

async function connectMachine(token: string) {
  const ws = new WebSocket(`${base.replace('http', 'ws')}/api/machine/channel?token=${token}`)
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data)) as OfServer
    if (m.t !== 'pede') return
    const r: OfMachine = { t: 'resposta', id: m.id, ok: true, dados: answer(m.ordem) }
    ws.send(JSON.stringify(r))
  }
  await new Promise((ok) => {
    ws.onopen = ok
  })
  return ws
}

beforeAll(async () => {
  const cfg = config({ DATA_DIR: dir, OLLAMA_URL: 'http://127.0.0.1:1' })
  const cipher = await createCipher('e'.repeat(32))
  srv = Bun.serve({
    port: 0,
    fetch(req, s) {
      if (app.maquinas.upgrade(req, s)) return undefined
      return app.app.fetch(req)
    },
    websocket: {
      open: (ws) => app.maquinas.websocket.open(ws as never),
      message: (ws, m) => app.maquinas.websocket.message(ws as never, m),
      close: (ws) => app.maquinas.websocket.close(ws as never),
      pong: (ws) => app.maquinas.websocket.pong(ws as never),
    },
  })
  base = `http://localhost:${srv.port}`
  app = createApp({ config: cfg, db: db, cifra: cipher })
})

afterAll(() => {
  app.encerra()
  app.maquinas.encerra()
  srv.stop(true)
  rmSync(dir, { recursive: true, force: true })
})

describe('screen handed back, end to end', () => {
  test('the person takes over, changes the screen, returns it, and the agent acts on the new state', async () => {
    const account = await request('/api/account/signup', {
      nome: 'Ana Lima',
      email: 'ana@ex.com',
      senha: '12345678',
    })
    const w = account.workspaces[0]?.id ?? ''
    const created = await request(`/api/w/${w}/machines`, { nome: 'Notebook', tipo: 'conectada' })
    const machineId = created.maquina.id
    const machine = await connectMachine(created.token)
    await until(() => app.maquinas.enabled(machineId))

    const agent = db.createAgent(w, {
      nome: 'Teo',
      funcao: 'Dev',
      cor: 'turquoise',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      acessos: { conversas: 'escrever', computador: 'escrever' },
      responsavelId: account.pessoa.id,
    })

    const takeChangeAndReturn = async () => {
      await Bun.sleep(5)
      const screen = new WebSocket(
        `${base.replace('http', 'ws')}/api/w/${w}/machines/${machineId}/screen/${agent.id}?modo=assumir`,
        { headers: { cookie } } as never,
      )
      await until(() => app.maquinas.assumedBy(machineId, agent.id) !== null)
      page.text = 'Cancel the subscription'
      screen.close()
      await until(() => db.screenReturn(w, machineId, agent.id) !== null)
      await Bun.sleep(5)
    }

    let seen = ''
    const script = [
      async () => [{ id: 'a', nome: 'navegador_ler', argumentos: {} }],
      async () => {
        await takeChangeAndReturn()
        return [{ id: 'b', nome: 'navegador_clicar', argumentos: { alvo: 'Send' } }]
      },
      async () => [{ id: 'c', nome: 'navegador_clicar', argumentos: { alvo: 'Keep the subscription' } }],
    ]
    const engine = new Motor({
      db: db,
      dataDir: dir,
      avisa: () => {},
      chave: () => undefined,
      ollamaUrl: 'http://127.0.0.1:1',
      claudeBin: 'claude',
      maquinas: app.maquinas,
      maquinaPadrao: () => machineId,
      provedorDe: () => ({
        async responde(turn) {
          seen = JSON.stringify(turn.turnos)
          const calls = (await script.shift()?.()) ?? []
          return { texto: calls.length ? '' : 'done', chamadas: calls, uso: { entrada: 1, saida: 1 } }
        },
      }),
    })

    const conversation = engine.direct(w, account.pessoa.id, agent)
    const run = db.createRun({
      workspaceId: w,
      agenteId: agent.id,
      conversaId: conversation.id,
      pedido: 'send the order',
      pessoaId: account.pessoa.id,
    })
    engine.enqueue(run)
    await engine.idle(30_000)

    expect(clicks).toEqual([{ target: 'Keep the subscription', on: 'Cancel the subscription' }])
    expect(seen).toContain('Ana Lima used the screen until')
    expect(seen).toContain('Cancel the subscription')
    machine.close()
  }, 60_000)
})
