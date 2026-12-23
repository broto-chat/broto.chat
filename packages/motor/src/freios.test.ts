import { describe, expect, test } from 'bun:test'
import { Banco } from '@broto/db'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { Freios, MAX_ALERTAS } from './freios'
import { Motor } from './motor'

const p = { tetoTrabalhos: 2, janelaTetoMs: 1000, janelaAlertaMs: 500 }

describe('freios', () => {
  test('the alert map does not grow without limit with 5000 distinct titles', () => {
    const f = new Freios(p)
    for (let i = 0; i < 5000; i++) f.resumeAlerta('a', `titulo-${i}`, i)
    expect(f.alertasGuardados).toBeLessThanOrEqual(MAX_ALERTAS)
    expect(f.resumeAlerta('a', 'titulo-4999', 5000)).toBe(1)
  })

  test('expired windows are pruned', () => {
    const f = new Freios(p)
    for (let i = 0; i < MAX_ALERTAS; i++) f.resumeAlerta('a', `t-${i}`, 0)
    f.resumeAlerta('a', 'novo', 10_000)
    expect(f.alertasGuardados).toBe(1)
  })

  test('teto de trabalhos por agente e por janela', () => {
    const f = new Freios(p)
    expect(f.podeIniciar('a', 0)).toBe(true)
    expect(f.podeIniciar('a', 10)).toBe(true)
    expect(f.podeIniciar('a', 20)).toBe(false)
    expect(f.podeIniciar('b', 20)).toBe(true)
    expect(f.podeIniciar('a', 1500)).toBe(true)
  })

  test('teto 0 desliga', () => {
    const f = new Freios({ ...p, tetoTrabalhos: 0 })
    for (let i = 0; i < 50; i++) expect(f.podeIniciar('a', i)).toBe(true)
  })

  test('a repeated alert in the window becomes a summary; after the window another opens', () => {
    const f = new Freios(p)
    expect(f.resumeAlerta('a', 'x', 0)).toBe(0)
    expect(f.resumeAlerta('a', 'x', 100)).toBe(1)
    expect(f.resumeAlerta('a', 'x', 200)).toBe(2)
    expect(f.resumeAlerta('a', 'y', 200)).toBe(0)
    expect(f.resumeAlerta('a', 'x', 600)).toBe(0)
  })
})

describe('engine brakes', () => {
  const montar = (freios: object) => {
    const db = new Banco()
    const pes = db.criaPessoa('a@b.c', 'Ana', 'x')
    const w = db.criaWorkspace('Time', pes.id)
    const agente = db.criaAgente(w.id, {
      nome: 'Teo',
      funcao: 'Dev',
      cor: 'turquoise',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      responsavelId: pes.id,
    })
    const dataDir = pastaTemporaria('broto-freios-')
    const motor = new Motor({
      db,
      dataDir,
      avisa: () => {},
      chave: () => undefined,
      ollamaUrl: 'http://localhost:11434',
      claudeBin: 'claude',
      freios,
    })
    const evento = (tipo: 'webhook' | 'routine', titulo: string) =>
      db.criaEvento({ workspaceId: w.id, agenteId: agente.id, tipo, titulo, texto: titulo, prontoEm: 0 })
    return { db, w, agente, pes, motor, evento }
  }
  const fecha = (db: Banco, w: { id: string }) => {
    for (const e of db.execucoes(w.id)) db.atualizaExecucao(e.id, { estado: 'ready' })
  }

  test('a repeated alert becomes a summary and creates no run', () => {
    const { db, w, motor, evento } = montar({ tetoTrabalhos: 0 })
    evento('webhook', 'disco cheio')
    expect(motor.consomeEventos()).toBe(1)
    fecha(db, w)
    evento('webhook', 'disco cheio')
    expect(motor.consomeEventos()).toBe(0)
    expect(db.execucoes(w.id)).toHaveLength(1)
    expect(db.eventosEntrada(w.id).map((e) => e.estado)).toContain('discarded')
    expect(db.eventos(w.id).some((e) => e.tipo === 'freio.alerta')).toBe(true)
  })

  test('job cap refuses with a trace', () => {
    const { db, w, motor, evento } = montar({ tetoTrabalhos: 1, janelaAlertaMs: 0 })
    evento('routine', 'a')
    expect(motor.consomeEventos()).toBe(1)
    fecha(db, w)
    evento('routine', 'b')
    expect(motor.consomeEventos()).toBe(0)
    expect(db.execucoes(w.id)).toHaveLength(1)
    expect(db.eventos(w.id).some((e) => e.tipo === 'freio.teto')).toBe(true)
  })

  test("a person's message is not dropped by the cap: it stays in the inbox and the conversation gets a single notice", () => {
    const { db, w, agente, pes, motor } = montar({ tetoTrabalhos: 1, janelaAlertaMs: 0 })
    const conversa = db.criaConversa(
      w.id,
      'direta',
      'Ana e Teo',
      [
        { tipo: 'pessoa', id: pes.id },
        { tipo: 'agente', id: agente.id },
      ],
      { agenteId: agente.id },
    )
    const msg = (texto: string) =>
      db.criaEvento({
        workspaceId: w.id,
        agenteId: agente.id,
        tipo: 'message',
        conversaId: conversa.id,
        texto,
        prontoEm: 0,
      })
    msg('um')
    expect(motor.consomeEventos()).toBe(1)
    fecha(db, w)
    msg('dois')
    expect(motor.consomeEventos()).toBe(0)
    expect(motor.consomeEventos()).toBe(0)
    expect(db.eventosEntrada(w.id).filter((e) => e.estado === 'pending')).toHaveLength(1)
    const avisos = db.mensagens(conversa.id).filter((m) => m.texto.includes('vou esperar'))
    expect(avisos).toHaveLength(1)
  })

  test('run now (routine type) and alerts from different routines do not become a summary', () => {
    const { db, w, motor, evento } = montar({ tetoTrabalhos: 0 })
    evento('routine', 'manual')
    expect(motor.consomeEventos()).toBe(1)
    fecha(db, w)
    evento('routine', 'manual')
    expect(motor.consomeEventos()).toBe(1)
    expect(db.eventos(w.id).some((e) => e.tipo === 'freio.alerta')).toBe(false)
  })
})
