/**
 * ADR 0059: o agente sem máquina própria usa a do time, e pede a mão da pessoa na tela quando só
 * ela pode fazer algo. Sem rede: o provedor segue um roteiro e a máquina é falsa.
 */

import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Db } from '@broto/db'
import type { Agent, Id, Order } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { Engine } from './engine'
import type { EngineMachines } from './engine/base'
import type { Call, Provider, RequestRecord, ResponseRecord } from './history'
import { emptyPageHint } from './tools/web'

const folders: string[] = []
afterEach(() => {
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

function prepare(calls: Call[], teamWithMachine = true) {
  const dataDir = temporaryFolder('broto-ajuda-tela-')
  folders.push(dataDir)
  const db = new Db()
  const p = db.createPerson('ana@b.c', 'Ana', 'x')
  const w = db.createWorkspace('Time', p.id)
  const machine = db.createMachine({ workspaceId: w.id, nome: 'Este servidor', tipo: 'server' }, 'h')
  const seen: RequestRecord[] = []
  let i = 0
  const provider: Provider = {
    async responde(pedido: RequestRecord): Promise<ResponseRecord> {
      seen.push(pedido)
      const c = calls[i++]
      return { texto: c ? '' : 'pronto', chamadas: c ? [c] : [], uso: { entrada: 1, saida: 1 } }
    },
  }
  let assumed: Id | null = null
  const orders: Order[] = []
  const central: EngineMachines = {
    ligada: () => true,
    assumidaPor: () => assumed,
    wait: async () => {},
    async pede<T>(_m: Id, o: Order) {
      orders.push(o)
      return { png: 'iVBORw0KGgo=', largura: 1280, altura: 800 } as T
    },
  }
  const engine = new Engine({
    db,
    dataDir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    provedorDe: (_a: Agent) => provider,
    maquinas: central,
    ...(teamWithMachine ? { maquinaPadrao: () => machine.id } : {}),
  })
  const teo = db.createAgent(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
    acessos: { conversas: 'escrever', computador: 'escrever' },
    responsavelId: p.id,
  })
  const conversation = engine.direct(w.id, p.id, teo)
  const request = (text: string) => {
    db.createMessage({ conversaId: conversation.id, autorTipo: 'person', autorId: p.id, texto: text })
    const e = db.createRun({
      workspaceId: w.id,
      agenteId: teo.id,
      conversaId: conversation.id,
      pedido: text,
      pessoaId: p.id,
    })
    engine.enqueue(e)
    return e
  }
  return {
    db,
    p,
    w,
    motor: engine,
    teo,
    pede: request,
    vistos: seen,
    ordens: orders,
    assume: (q: Id | null) => (assumed = q),
  }
}

const names = (p?: RequestRecord) => (p?.ferramentas ?? []).map((f) => f.nome)

describe('team machine', () => {
  test("without its own machine, the agent uses the team's: it has a browser, screen and the help request", async () => {
    const { motor, pede, vistos } = prepare([])
    pede('abra o site')
    await motor.idle()
    expect(names(vistos[0])).toEqual(
      expect.arrayContaining(['navegador_abrir', 'tela_ver', 'pedir_ajuda_na_tela']),
    )
    expect(vistos[0]?.sistema).toContain('pedir_ajuda_na_tela')
  })

  test('without a team machine, no screen', async () => {
    const { motor, pede, vistos } = prepare([], false)
    pede('abra o site')
    await motor.idle()
    expect(names(vistos[0])).not.toContain('navegador_abrir')
    expect(names(vistos[0])).not.toContain('pedir_ajuda_na_tela')
  })

  test('a machine from another workspace does not count', async () => {
    const { db, motor, pede, vistos } = prepare([], false)
    const other = db.createWorkspace('Outro', db.createPerson('rui@b.c', 'Rui', 'x').id)
    const foreign = db.createMachine({ workspaceId: other.id, nome: 'Dele', tipo: 'server' }, 'h2')
    ;(motor as unknown as { o: { maquinaPadrao: () => string } }).o.maquinaPadrao = () => foreign.id
    pede('abra o site')
    await motor.idle()
    expect(names(vistos[0])).not.toContain('navegador_abrir')
  })
})

describe('pedir_ajuda_na_tela', () => {
  test('waits for the person, and carries on with their note and the screen again', async () => {
    const { db, motor, p, w, pede, vistos, ordens } = prepare([
      { id: 'c1', nome: 'pedir_ajuda_na_tela', argumentos: { o_que: 'Entrar na conta Google da empresa' } },
    ])
    const e = pede('veja as experiências do site')
    await motor.idle()
    expect(db.getRun(e.id)?.estado).toBe('waiting')
    const [app] = db.approvals(w.id, 'pending')
    expect(app?.ferramenta).toBe('pedir_ajuda_na_tela')
    expect(app?.titulo).toBe('I need you on the screen: Entrar na conta Google da empresa')
    db.replyApproval(app?.id ?? '', 'Entrei com a conta suporte@')
    motor.decide(app?.id ?? '', 'approved', p.id)
    await motor.idle()
    expect(db.getRun(e.id)?.estado).toBe('ready')
    const after = JSON.stringify(vistos.at(-1)?.turnos)
    expect(after).toContain('Ana did what you asked on the screen')
    expect(after).toContain('Entrei com a conta suporte@')
    // olhou a tela de novo
    expect(ordens.some((o) => o.tipo === 'tela')).toBe(true)
  })

  test('"I can\'t right now": the agent finds out and does not look at the screen', async () => {
    const { db, motor, p, w, pede, ordens } = prepare([
      { id: 'c1', nome: 'pedir_ajuda_na_tela', argumentos: { o_que: 'Resolver o captcha' } },
    ])
    const e = pede('entre no painel')
    await motor.idle()
    const [app] = db.approvals(w.id, 'pending')
    motor.decide(app?.id ?? '', 'declined', p.id)
    await motor.idle()
    expect(db.getRun(e.id)?.estado).toBe('ready')
    expect(ordens.filter((o) => o.tipo === 'tela')).toHaveLength(0)
  })
})

describe('page that renders in the browser', () => {
  test('almost empty: with a machine, tells to open in the browser; without, says what is missing', () => {
    expect(emptyPageHint('MASP Exposições', true)).toContain('navegador_abrir')
    expect(emptyPageHint('MASP Exposições', false)).toContain('computer with a browser')
    expect(emptyPageHint('x'.repeat(500), true)).toBe('')
  })
})

describe('decision after the agent stopped', () => {
  test('approved when the work had already finished: the agent wakes in the same conversation to carry on', async () => {
    const { db, motor, p, w, pede, vistos } = prepare([
      { id: 'c1', nome: 'pedir_ajuda_na_tela', argumentos: { o_que: 'Digitar a senha do homolog' } },
    ])
    const e = pede('teste o login do homolog')
    await motor.idle()
    const [app] = db.approvals(w.id, 'pending')
    db.updateRun(e.id, { estado: 'stopped' })
    motor.decide(app?.id ?? '', 'approved', p.id)
    await motor.idle()
    const fresh = db.runs(w.id).find((x) => x.id !== e.id)
    expect(fresh?.conversaId).toBe(e.conversaId)
    const first = vistos.at(-1)?.turnos?.[0]
    const request = first && 'texto' in first ? String(first.texto) : ''
    expect(request).toContain(
      'Ana approved "I need you on the screen: Digitar a senha do homolog" after you stopped',
    )
    expect(request).not.toContain('Whoever woke you was a colleague')
  })

  test('decidida a tempo, nada de trabalho a mais', async () => {
    const { db, motor, p, w, pede } = prepare([
      { id: 'c1', nome: 'pedir_ajuda_na_tela', argumentos: { o_que: 'Entrar na conta' } },
    ])
    pede('entre na conta')
    await motor.idle()
    const [app] = db.approvals(w.id, 'pending')
    motor.decide(app?.id ?? '', 'approved', p.id)
    await motor.idle()
    expect(db.runs(w.id)).toHaveLength(1)
  })
})
