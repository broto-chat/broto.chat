import { describe, expect, test } from 'bun:test'
import type { Notice, Run, Step } from '@broto/types'
import { createEvents } from './brotoEvents'

function build(openItem: string | null = null) {
  const seen: string[] = []
  const spied: string[] = []
  let t = 0
  const ev = createEvents({
    reage: (a, r) => seen.push(`${a}:${r}`),
    espia: (a) => spied.push(a),
    aberta: () => openItem,
    conversa: (id) => (id === 'c1' ? { agenteId: 'ag' } : undefined),
    agora: () => t,
  })
  return {
    ev,
    vistas: seen,
    espiou: spied,
    passa: (ms: number) => {
      t += ms
    },
  }
}

const exec = (o: Partial<Run>): Notice =>
  ({
    tipo: 'execucao',
    execucao: {
      id: 'e1',
      agenteId: 'ag',
      conversaId: 'c1',
      pedido: 'oi',
      estado: 'running',
      passos: [],
      ...o,
    } as Run,
  }) as Notice

const steps = (n: number, failed = false): Step[] =>
  Array.from({ length: n }, (_, i) => ({
    texto: `p${i}`,
    estado: failed && i === 0 ? 'falhou' : 'feito',
    em: i,
  }))

describe('event map', () => {
  test('message from a person with the conversation closed', () => {
    const { ev, vistas } = build()
    const a = {
      tipo: 'mensagem',
      conversaId: 'c1',
      mensagem: { id: 'm1', autorTipo: 'person', threadId: null },
    } as Notice
    ev.processa(a)
    ev.processa(a)
    expect(vistas).toEqual(['ag:chegou-mensagem'])
  })
  test('open conversation or agent speaking does not react', () => {
    const { ev, vistas } = build('c1')
    ev.processa({
      tipo: 'mensagem',
      conversaId: 'c1',
      mensagem: { id: 'm1', autorTipo: 'person', threadId: null },
    } as Notice)
    const b = build()
    b.ev.processa({
      tipo: 'mensagem',
      conversaId: 'c1',
      mensagem: { id: 'm2', autorTipo: 'agent', threadId: null },
    } as Notice)
    expect(vistas.length + b.vistas.length).toBe(0)
  })
  test('execution starts: short and long request', () => {
    const a = build()
    a.ev.processa(exec({ estado: 'queued' }))
    a.ev.processa(exec({ estado: 'running' }))
    expect(a.vistas).toEqual(['ag:pensa-rapido'])
    const b = build()
    b.ev.processa(exec({ pedido: 'x'.repeat(301) }))
    expect(b.vistas).toEqual(['ag:respira-fundo'])
  })
  test('confere-lista every 3 steps and ops when a step fails', () => {
    const { ev, vistas } = build()
    ev.processa(exec({}))
    ev.processa(exec({ passos: steps(2) }))
    ev.processa(exec({ passos: steps(3) }))
    ev.processa(exec({ passos: steps(3) }))
    ev.processa(exec({ passos: steps(4, true) }))
    expect(vistas).toEqual(['ag:pensa-rapido', 'ag:confere-lista', 'ag:ops'])
  })
  test('waiting, ready, comemora, aliviado, murcha, suspira', () => {
    const a = build()
    a.ev.processa(exec({}))
    a.ev.processa(exec({ estado: 'waiting' }))
    a.ev.processa(exec({ estado: 'waiting' }))
    a.ev.processa(exec({ estado: 'ready', passos: steps(2) }))
    expect(a.vistas.slice(1)).toEqual(['ag:espera-resposta', 'ag:enviou'])
    const b = build()
    b.ev.processa(exec({}))
    b.ev.processa(exec({ estado: 'ready', passos: steps(8) }))
    expect(b.vistas.at(-1)).toBe('ag:comemora')
    const c = build()
    c.ev.processa(exec({ id: 'e1' }))
    c.ev.processa(exec({ id: 'e1', estado: 'failed' }))
    c.passa(60_000)
    c.ev.processa(exec({ id: 'e2' }))
    c.ev.processa(exec({ id: 'e2', estado: 'ready' }))
    expect(c.vistas).toEqual(['ag:pensa-rapido', 'ag:murcha', 'ag:pensa-rapido', 'ag:aliviado'])
    const d = build()
    d.ev.processa(exec({}))
    d.ev.processa(exec({ estado: 'stopped' }))
    expect(d.vistas.at(-1)).toBe('ag:suspira')
  })
  test('approval, memory, task, delivery and delegation (without repeating)', () => {
    const { ev, vistas, espiou } = build()
    const notices = [
      { tipo: 'aprovacao', aprovacao: { id: 'a1', agenteId: 'ag', estado: 'pending' } },
      { tipo: 'aprovacao', aprovacao: { id: 'a1', agenteId: 'ag', estado: 'approved' } },
      { tipo: 'aprovacao', aprovacao: { id: 'a2', agenteId: 'ag', estado: 'declined' } },
      { tipo: 'memoria', memoria: { id: 'm', agenteId: 'ag', estado: 'active' } },
      { tipo: 'tarefa', tarefa: { id: 't', agenteId: 'ag', estado: 'done' } },
      { tipo: 'entrega', entrega: { id: 'e', agenteId: 'ag' } },
      { tipo: 'delegacao', delegacao: { id: 'd', paraAgenteId: 'outro' } },
    ] as unknown as Notice[]
    for (const a of notices) ev.processa(a)
    for (const a of notices) ev.processa(a)
    expect(vistas).toEqual([
      'ag:espera-resposta',
      'ag:concorda',
      'ag:encolhe',
      'ag:olha-diagonal',
      'ag:pulinho',
      'ag:orgulhoso',
      'outro:inclina-curioso',
    ])
    expect(espiou).toEqual(['ag', 'ag'])
  })
  test('execution first seen already ahead (page reloaded) does not react', () => {
    for (const state of ['waiting', 'ready', 'failed', 'stopped'] as const) {
      const { ev, vistas } = build()
      ev.processa(exec({ estado: state, passos: steps(8) }))
      expect(vistas).toEqual([])
    }
  })
  test('reopened task: completing again reacts and peeks again', () => {
    const { ev, vistas, espiou } = build()
    const task = (state: string) =>
      ({ tipo: 'tarefa', tarefa: { id: 't', agenteId: 'ag', estado: state } }) as unknown as Notice
    ev.processa(task('done'))
    ev.processa(task('done'))
    ev.processa(task('aberta'))
    ev.processa(task('done'))
    expect(vistas).toEqual(['ag:pulinho', 'ag:pulinho'])
    expect(espiou).toEqual(['ag', 'ag'])
  })
})
