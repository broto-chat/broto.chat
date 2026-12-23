import { describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Banco } from '@broto/db'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { LIMITES_COMANDO, rodaComLimites } from './comando'
import { ferramenta } from './ferramentas'

const cwd = pastaTemporaria('broto-cmd-')
process.on('exit', () => rmSync(cwd, { recursive: true, force: true }))
const env = { PATH: process.env.PATH }

describe('limites de comando', () => {
  test('safe default: 60 s and 256 KB', () => {
    expect(LIMITES_COMANDO).toEqual({ segundos: 60, maxSaidaKb: 256 })
  })

  test('a child holding the pipe is also killed at the time limit', async () => {
    const r = await rodaComLimites(
      ['sh', '-c', 'sleep 30; echo x'],
      { cwd, env },
      { segundos: 1, maxSaidaKb: 16 },
    )
    expect(r.estouro).toBe('tempo')
    expect(r.ms).toBeLessThan(5000)
  })

  test('a normal command finishes without overflow', async () => {
    const r = await rodaComLimites(['sh', '-c', 'echo oi; echo erro >&2'], { cwd, env })
    expect(r.codigo).toBe(0)
    expect(r.estouro).toBeNull()
    expect(r.saida).toContain('oi')
    expect(r.saida).toContain('[stderr]')
  })

  test('timed out: it is terminated and flagged', async () => {
    const r = await rodaComLimites(['sh', '-c', 'sleep 30'], { cwd, env }, { segundos: 1, maxSaidaKb: 10 })
    expect(r.estouro).toBe('tempo')
    expect(r.ms).toBeLessThan(5000)
  })

  test('endless output: it is cut off at the limit, without filling memory', async () => {
    const r = await rodaComLimites(['sh', '-c', 'yes'], { cwd, env }, { segundos: 20, maxSaidaKb: 8 })
    expect(r.estouro).toBe('saida')
    expect(r.bytes).toBeLessThanOrEqual(8 * 1024)
    expect(r.saida.length).toBeLessThanOrEqual(8 * 1024 + 20)
  })

  test('rodar_comando leaves a trace (who, what, result) and warns of overflow, without leaking a secret', async () => {
    const db = new Banco()
    const p = db.criaPessoa('a@b.c', 'Ana', 'x')
    const w = db.criaWorkspace('Time', p.id)
    const agente = db.criaAgente(w.id, {
      nome: 'Teo',
      funcao: 'Dev',
      cor: 'turquoise',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      responsavelId: p.id,
    })
    const ctx = {
      db,
      agente,
      execucao: { id: 'x1' } as never,
      pasta: cwd,
      avisa: () => {},
      partes: [],
      enfileira: () => {},
      comandos: { segundos: 1, maxSaidaKb: 4 },
    }
    const roda = (c: string) =>
      (ferramenta('rodar_comando') as NonNullable<ReturnType<typeof ferramenta>>).executa(ctx, { comando: c })
    const ok = String(await roda('echo feito'))
    expect(ok).toContain('exit code 0')
    const longo = String(await roda('yes'))
    expect(longo).toContain('output exceeded 4 KB')
    const lento = String(await roda('sleep 30'))
    expect(lento).toContain('passou de 1 s')
    const eventos = db.eventos(w.id, 50, { tipo: 'comando.executado' })
    expect(eventos).toHaveLength(3)
    const [ultimo] = eventos
    expect(ultimo?.atorId).toBe(agente.id)
    expect(ultimo?.dados).toMatchObject({ estouro: 'tempo', onde: 'local', execucaoId: 'x1' })
    expect(eventos.map((e) => (e.dados as { estouro: unknown }).estouro).sort()).toEqual([
      null,
      'saida',
      'tempo',
    ])
  })
  test("on the user's machine, the snapshot id goes to the trace (and a strange id does not)", async () => {
    const db = new Banco()
    const p = db.criaPessoa('a@b.c', 'Ana', 'x')
    const w = db.criaWorkspace('Time', p.id)
    const agente = db.criaAgente(w.id, {
      nome: 'Teo',
      funcao: 'Dev',
      cor: 'turquoise',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      responsavelId: p.id,
    })
    const respostas = [
      { saida: 'ok', codigo: 0, retrato: '1765650000000-a1b2c3' },
      { saida: 'ok', codigo: 0, retrato: '../../etc' },
    ]
    const central = { ligada: () => true, pede: async () => respostas.shift() }
    const ctx = {
      db,
      agente,
      execucao: { id: 'x2' } as never,
      pasta: cwd,
      avisa: () => {},
      partes: [],
      enfileira: () => {},
      maquina: { id: 'm1', central },
    }
    const f = ferramenta('rodar_comando') as NonNullable<ReturnType<typeof ferramenta>>
    await f.executa(ctx as never, { comando: 'echo a' })
    await f.executa(ctx as never, { comando: 'echo b' })
    const dados = db
      .eventos(w.id, 50, { tipo: 'comando.executado' })
      .map((e) => e.dados as { retrato?: string })
    expect(dados.map((d) => d.retrato).sort()).toEqual(['1765650000000-a1b2c3', undefined])
  })
})
