import { describe, expect, spyOn, test } from 'bun:test'
import { Banco } from '@broto/db'
import type { Maquina, Ordem } from '@broto/tipos'
import { CentralMaquinas, novoToken } from './maquinas'

const central = () =>
  new CentralMaquinas({
    db: new Banco(),
    avisa: () => {},
    enderecoInterno: () => 'http://127.0.0.1:3000',
    dataDir: '/tmp/broto-teste',
  })

const liga = (c: CentralMaquinas, maquinaId: string) =>
  c.websocket.open({
    data: { tipo: 'canal', maquinaId },
    send: () => 0,
    close: () => {},
    ping: () => 0,
  } as unknown as Parameters<typeof c.websocket.open>[0])

const manda = (c: CentralMaquinas, maquinaId: string, ordem: Ordem) =>
  c.pede(maquinaId, ordem, 5).catch(() => null)

describe('token da máquina', () => {
  test('começa com bm_: nunca com hífen, que a linha de comando leria como opção', () => {
    for (let i = 0; i < 200; i++) {
      const t = novoToken()
      expect(t).toStartWith('bm_')
      expect(t.length).toBeGreaterThan(40)
    }
  })
})

describe('registro das ordens', () => {
  test('não guarda o que foi digitado nem o comando inteiro', async () => {
    const c = central()
    liga(c, 'm1')
    await manda(c, 'm1', { tipo: 'teclado', agente: 'a1', texto: 'minha-senha-secreta' })
    await manda(c, 'm1', {
      tipo: 'exec',
      agente: 'a1',
      comando: `echo ${'x'.repeat(200)}\nexport SEGREDO=abc`,
    })
    const [exec, teclado] = c.registro('m1')
    expect(teclado?.resumo).toBe('Digitou 19 caracteres')
    expect(JSON.stringify(c.registro('m1'))).not.toContain('minha-senha-secreta')
    expect(exec?.resumo.length).toBeLessThanOrEqual('Rodou: '.length + 80)
    expect(exec?.resumo).not.toContain('SEGREDO')
  })

  test('foto da tela, miniatura e saúde não entram: são leituras frequentes', async () => {
    const c = central()
    liga(c, 'm2')
    await manda(c, 'm2', { tipo: 'tela', agente: 'a1' })
    await manda(c, 'm2', { tipo: 'miniatura', agente: 'a1' })
    await manda(c, 'm2', { tipo: 'saude' })
    expect(c.registro('m2')).toEqual([])
  })
})

describe('máquina no Docker', () => {
  test('o token vai pelo ambiente do docker, com -e sem valor, e nunca nos argumentos', async () => {
    const token = 'bm_token-secreto-do-docker'
    const chamadas: { cmd: string[]; env: Record<string, string> | undefined }[] = []
    const espiao = spyOn(Bun, 'spawnSync').mockImplementation(((
      cmd: string[],
      op?: { env?: Record<string, string> },
    ) => {
      chamadas.push({ cmd, env: op?.env })
      return { exitCode: 0, stderr: Buffer.from('') }
    }) as unknown as typeof Bun.spawnSync)
    try {
      await central().ligaNoDocker({ id: 'maq-d' } as Maquina, token)
    } finally {
      espiao.mockRestore()
    }
    const run = chamadas.find((c) => c.cmd[1] === 'run')
    expect(run?.cmd.join(' ')).not.toContain(token)
    expect(run?.cmd).toContain('BROTO_TOKEN')
    expect(run?.env?.BROTO_TOKEN).toBe(token)
  })
})
