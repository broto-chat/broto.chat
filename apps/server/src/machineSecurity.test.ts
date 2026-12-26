import { afterEach, describe, expect, spyOn, test } from 'bun:test'
import { Db } from '@broto/db'
import type { Machine, Order } from '@broto/types'
import { CentralMachines, newToken } from './machines'

const central = () =>
  new CentralMachines({
    db: new Db(),
    avisa: () => {},
    enderecoInterno: () => 'http://127.0.0.1:3000',
    dataDir: '/tmp/broto-teste',
  })

type Ws = Parameters<CentralMachines['websocket']['open']>[0]
const openItems: (() => void)[] = []
afterEach(() => {
  for (const close of openItems.splice(0)) close()
})

const enable = (c: CentralMachines, machineId: string) => {
  const ws = {
    data: { tipo: 'canal', maquinaId: machineId },
    send: () => 0,
    close: () => {},
    ping: () => 0,
  } as unknown as Ws
  c.websocket.open(ws)
  openItems.push(() => c.websocket.close(ws))
}

const send = (c: CentralMachines, machineId: string, order: Order) =>
  c.request(machineId, order, 5).catch(() => null)

describe('machine token', () => {
  test('starts with bm_: never with a hyphen, which the command line would read as an option', () => {
    for (let i = 0; i < 200; i++) {
      const t = newToken()
      expect(t).toStartWith('bm_')
      expect(t.length).toBeGreaterThan(40)
    }
  })
})

describe('order log', () => {
  test('does not store what was typed nor the whole command', async () => {
    const c = central()
    enable(c, 'm1')
    await send(c, 'm1', { tipo: 'teclado', agente: 'a1', texto: 'minha-senha-secreta' })
    await send(c, 'm1', {
      tipo: 'exec',
      agente: 'a1',
      comando: `echo ${'x'.repeat(200)}\nexport SEGREDO=abc`,
    })
    const [exec, keyboard] = c.record('m1')
    expect(keyboard?.resumo).toBe('Digitou 19 caracteres')
    expect(JSON.stringify(c.record('m1'))).not.toContain('minha-senha-secreta')
    expect(exec?.resumo.length).toBeLessThanOrEqual('Rodou: '.length + 80)
    expect(exec?.resumo).not.toContain('SEGREDO')
  })

  test('screenshot, thumbnail and health do not get in: they are frequent reads', async () => {
    const c = central()
    enable(c, 'm2')
    await send(c, 'm2', { tipo: 'tela', agente: 'a1' })
    await send(c, 'm2', { tipo: 'miniatura', agente: 'a1' })
    await send(c, 'm2', { tipo: 'saude' })
    expect(c.record('m2')).toEqual([])
  })
})

describe('machine in Docker', () => {
  test('the token goes through the docker environment, with -e without value, and never in the arguments', async () => {
    const token = 'bm_token-secreto-do-docker'
    const calls: { cmd: string[]; env: Record<string, string> | undefined }[] = []
    const spy = spyOn(Bun, 'spawnSync').mockImplementation(((
      cmd: string[],
      op?: { env?: Record<string, string> },
    ) => {
      calls.push({ cmd, env: op?.env })
      return { exitCode: 0, stderr: Buffer.from('') }
    }) as unknown as typeof Bun.spawnSync)
    try {
      await central().enableInDocker({ id: 'maq-d' } as Machine, token)
    } finally {
      spy.mockRestore()
    }
    const run = calls.find((c) => c.cmd[1] === 'run')
    expect(run?.cmd.join(' ')).not.toContain(token)
    expect(run?.cmd).toContain('BROTO_TOKEN')
    expect(run?.env?.BROTO_TOKEN).toBe(token)
  })
})
