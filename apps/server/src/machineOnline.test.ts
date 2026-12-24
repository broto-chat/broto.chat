import { expect, test } from 'bun:test'
import { Db } from '@broto/db'
import type { ServerWebSocket } from 'bun'
import { CentralMachines } from './machines'

const system = {
  so: 'linux',
  host: 'mesa',
  cpus: 2,
  memoriaMb: 2048,
  tela: false,
  navegador: false,
  versao: '0',
}

function build(waitMs: number) {
  const db = new Db()
  const owner = db.createPerson('dono@exemplo.com', 'Dono', 'x')
  const w = db.createWorkspace('Time', owner.id)
  const m = db.createMachine({ workspaceId: w.id, nome: 'Mesa', tipo: 'connected' }, 'h')
  const central = new CentralMachines({
    db,
    avisa: () => {},
    enderecoInterno: () => '',
    dataDir: '',
    esperaMs: waitMs,
  })
  const connection = () => {
    const ws = {
      data: { tipo: 'canal', maquinaId: m.id },
      send: () => 0,
      close: () => {},
      ping: () => 0,
    } as unknown as ServerWebSocket<{ tipo: 'canal'; maquinaId: string }>
    return { ws }
  }
  type Ws = Parameters<typeof central.websocket.open>[0]
  const enable = () => {
    const c = connection()
    central.websocket.open(c.ws as unknown as Ws)
    central.websocket.message(c.ws as unknown as Ws, JSON.stringify({ t: 'ola', versao: 1, sistema: system }))
    return c
  }
  const fall = (c: ReturnType<typeof connection>, code: number) =>
    central.websocket.close(c.ws as unknown as Ws, code)
  return { db, m, central, liga: enable, cai: fall }
}

test('ligada ao dar olá; caiu sem fechar, fica dormindo com a hora da última vez vista', () => {
  const { db, m, central, liga, cai } = build(50)
  const c = liga()
  expect(central.situation(m.id).situacao).toBe('ligada')
  const seen = central.situation(m.id).vistaEm
  cai(c, 1006)
  const saved = db.machine(m.id)
  expect(saved?.estado).toBe('disconnected')
  expect(saved?.saiuSemAviso).toBe(true)
  expect(saved?.ultimoSinal).toBe(seen)
  expect(central.situation(m.id).situacao).toBe('dormindo')
})

test('desligada de propósito está fora; voltar limpa a queda sem aviso', () => {
  const { db, m, central, liga, cai } = build(50)
  cai(liga(), 1000)
  expect(db.machine(m.id)?.saiuSemAviso).toBe(false)
  expect(central.situation(m.id).situacao).toBe('fora')
  liga()
  expect(db.machine(m.id)?.saiuSemAviso).toBe(false)
  expect(central.situation(m.id).situacao).toBe('ligada')
})

test('o trabalho espera a máquina voltar e segue quando ela dá olá', async () => {
  const { m, central, liga, cai } = build(5_000)
  cai(liga(), 1006)
  const wait = central.wait(m.id)
  setTimeout(liga, 30)
  await expect(wait).resolves.toBeUndefined()
})

test('passou do tempo, falha dizendo desde quando está fora e quanto esperou', async () => {
  const { m, central, liga, cai } = build(40)
  cai(liga(), 1000)
  const error = await central.wait(m.id).then(
    () => null,
    (e: Error) => e.message,
  )
  expect(error).toMatch(/^The agent's computer has been offline since \d\d:\d\d\. I tried for 1 second\.$/)
})

test('máquina ligada não espera nada', async () => {
  const { m, central, liga } = build(10_000)
  liga()
  const start = Date.now()
  await central.wait(m.id)
  expect(Date.now() - start).toBeLessThan(50)
})

test('a pessoa interrompe a execução e a espera para na hora', async () => {
  const { m, central, liga, cai } = build(10_000)
  cai(liga(), 1006)
  const ctrl = new AbortController()
  const start = Date.now()
  const wait = central.wait(m.id, ctrl.signal)
  setTimeout(() => ctrl.abort(), 20)
  await expect(wait).rejects.toThrow('stopped while waiting for the machine')
  expect(Date.now() - start).toBeLessThan(1_000)
})

test('execução já interrompida não espera a máquina', async () => {
  const { m, central, liga, cai } = build(10_000)
  cai(liga(), 1006)
  const ctrl = new AbortController()
  ctrl.abort()
  await expect(central.wait(m.id, ctrl.signal)).rejects.toThrow('stopped while waiting for the machine')
})
