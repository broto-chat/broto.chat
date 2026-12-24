import { expect, test } from 'bun:test'
import { Db } from '@broto/db'
import type { ServerWebSocket } from 'bun'
import { CentralMaquinas } from './maquinas'

const sistema = {
  so: 'linux',
  host: 'mesa',
  cpus: 2,
  memoriaMb: 2048,
  tela: false,
  navegador: false,
  versao: '0',
}

function monta(esperaMs: number) {
  const db = new Db()
  const dono = db.createPerson('dono@exemplo.com', 'Dono', 'x')
  const w = db.createWorkspace('Time', dono.id)
  const m = db.createMachine({ workspaceId: w.id, nome: 'Mesa', tipo: 'connected' }, 'h')
  const central = new CentralMaquinas({
    db,
    avisa: () => {},
    enderecoInterno: () => '',
    dataDir: '',
    esperaMs,
  })
  const conexao = () => {
    const ws = {
      data: { tipo: 'canal', maquinaId: m.id },
      send: () => 0,
      close: () => {},
      ping: () => 0,
    } as unknown as ServerWebSocket<{ tipo: 'canal'; maquinaId: string }>
    return { ws }
  }
  type Ws = Parameters<typeof central.websocket.open>[0]
  const liga = () => {
    const c = conexao()
    central.websocket.open(c.ws as unknown as Ws)
    central.websocket.message(c.ws as unknown as Ws, JSON.stringify({ t: 'ola', versao: 1, sistema }))
    return c
  }
  const cai = (c: ReturnType<typeof conexao>, codigo: number) =>
    central.websocket.close(c.ws as unknown as Ws, codigo)
  return { db, m, central, liga, cai }
}

test('ligada ao dar olá; caiu sem fechar, fica dormindo com a hora da última vez vista', () => {
  const { db, m, central, liga, cai } = monta(50)
  const c = liga()
  expect(central.situacao(m.id).situacao).toBe('ligada')
  const vista = central.situacao(m.id).vistaEm
  cai(c, 1006)
  const guardada = db.machine(m.id)
  expect(guardada?.estado).toBe('disconnected')
  expect(guardada?.saiuSemAviso).toBe(true)
  expect(guardada?.ultimoSinal).toBe(vista)
  expect(central.situacao(m.id).situacao).toBe('dormindo')
})

test('desligada de propósito está fora; voltar limpa a queda sem aviso', () => {
  const { db, m, central, liga, cai } = monta(50)
  cai(liga(), 1000)
  expect(db.machine(m.id)?.saiuSemAviso).toBe(false)
  expect(central.situacao(m.id).situacao).toBe('fora')
  liga()
  expect(db.machine(m.id)?.saiuSemAviso).toBe(false)
  expect(central.situacao(m.id).situacao).toBe('ligada')
})

test('o trabalho espera a máquina voltar e segue quando ela dá olá', async () => {
  const { m, central, liga, cai } = monta(5_000)
  cai(liga(), 1006)
  const espera = central.espera(m.id)
  setTimeout(liga, 30)
  await expect(espera).resolves.toBeUndefined()
})

test('passou do tempo, falha dizendo desde quando está fora e quanto esperou', async () => {
  const { m, central, liga, cai } = monta(40)
  cai(liga(), 1000)
  const erro = await central.espera(m.id).then(
    () => null,
    (e: Error) => e.message,
  )
  expect(erro).toMatch(/^The agent's computer has been offline since \d\d:\d\d\. I tried for 1 second\.$/)
})

test('máquina ligada não espera nada', async () => {
  const { m, central, liga } = monta(10_000)
  liga()
  const inicio = Date.now()
  await central.espera(m.id)
  expect(Date.now() - inicio).toBeLessThan(50)
})

test('a pessoa interrompe a execução e a espera para na hora', async () => {
  const { m, central, liga, cai } = monta(10_000)
  cai(liga(), 1006)
  const ctrl = new AbortController()
  const inicio = Date.now()
  const espera = central.espera(m.id, ctrl.signal)
  setTimeout(() => ctrl.abort(), 20)
  await expect(espera).rejects.toThrow('stopped while waiting for the machine')
  expect(Date.now() - inicio).toBeLessThan(1_000)
})

test('execução já interrompida não espera a máquina', async () => {
  const { m, central, liga, cai } = monta(10_000)
  cai(liga(), 1006)
  const ctrl = new AbortController()
  ctrl.abort()
  await expect(central.espera(m.id, ctrl.signal)).rejects.toThrow('stopped while waiting for the machine')
})
