import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/types/temporary'
import { AccountError } from './accountError'
import { Engine } from './engine'
import type { Call, Provider, RequestRecord, ResponseRecord } from './history'

// A segunda rodada do time no Mac (17/12/2026): a PM sem como mover tarefa, a reconexão da conta
// derrubando os 4 devs que ela acabava de chamar, e cada queda do servidor deixando uma linha
// "o motor foi reiniciado" por agente.

const folders: string[] = []
afterEach(() => {
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

type Step = (p: RequestRecord) => ResponseRecord | Promise<ResponseRecord>
function script(responses: Step[]): Provider & { pedidos: RequestRecord[] } {
  const requests: RequestRecord[] = []
  return {
    pedidos: requests,
    async responde(p) {
      requests.push({ ...p, turnos: structuredClone(p.turnos) })
      const r = responses[Math.min(requests.length - 1, responses.length - 1)]
      return r ? r(p) : { texto: 'ok', chamadas: [], uso: { entrada: 1, saida: 1 } }
    },
  }
}
const speech = (text: string) => () => ({ texto: text, chamadas: [], uso: { entrada: 1, saida: 1 } })
const call = (name: string, args: Record<string, unknown>) => (): ResponseRecord => ({
  texto: '',
  chamadas: [{ id: `c${Math.random().toString(36).slice(2, 7)}`, nome: name, argumentos: args } as Call],
  uso: { entrada: 1, saida: 1 },
})
const disconnected = () => {
  throw new AccountError('conta_desconectada', 'Claude Code', 'not logged in')
}

function scene(provider: Provider) {
  const dataDir = temporaryFolder('broto-robusto-')
  folders.push(dataDir)
  const db = new Db()
  const p = db.createPerson('a@b.c', 'Ana', 'x')
  const w = db.createWorkspace('Time', p.id)
  const engine = new Engine({
    db,
    dataDir,
    avisa: () => {},
    chave: () => undefined,
    ollamaUrl: 'http://localhost:11434',
    claudeBin: 'claude',
    provedorDe: () => provider,
    juntaMs: 0,
  })
  const fresh = (name: string, tasks: 'ler' | 'escrever' = 'escrever') =>
    db.createAgent(w.id, {
      nome: name,
      funcao: 'PM',
      cor: 'turquoise',
      instrucoes: '',
      provedor: 'claude-code',
      modelo: 'default',
      acessos: { tarefas: tasks },
      responsavelId: p.id,
    })
  const agent = fresh('Paula')
  const conversation = engine.direct(w.id, p.id, agent)
  return { db, p, w, motor: engine, agente: agent, conversa: conversation, novo: fresh }
}

const texts = (db: Db, conversationId: string) =>
  db
    .messages(conversationId)
    .filter((m) => m.autorTipo === 'agent')
    .map((m) => m.texto)

describe('a PM move o quadro', () => {
  test('muda estado, dono e prioridade, arquiva a repetida, e o motivo vira comentário', async () => {
    const provider = script([
      call('mover_tarefa', { numero: 1, estado: 'done', motivo: 'entrou na main pelo PR #701' }),
      call('mover_tarefa', { numero: 2, dono: 'Bruno', prioridade: 'high', motivo: 'triagem de hoje' }),
      call('mover_tarefa', { numero: 3, arquivar: true, motivo: 'repete a #2' }),
      call('mover_tarefa', { numero: 2, dono: 'Ninguém Existe', motivo: 'x' }),
      speech('movi'),
    ])
    const { db, w, motor, agente, conversa, novo } = scene(provider)
    const bruno = novo('Bruno')
    const t1 = db.createTask({ workspaceId: w.id, titulo: 'Ler o quadro', descricao: '' })
    const t2 = db.createTask({
      workspaceId: w.id,
      titulo: 'Erro de conta',
      descricao: '',
      agenteId: agente.id,
    })
    const t3 = db.createTask({ workspaceId: w.id, titulo: 'Erro de conta (cópia)', descricao: '' })
    motor.enqueue(
      db.createRun({ workspaceId: w.id, agenteId: agente.id, conversaId: conversa.id, pedido: 'triagem' }),
    )
    await motor.idle()
    expect(db.task(t1.id)?.estado).toBe('done')
    expect(db.task(t1.id)?.comentarios.at(-1)?.texto).toBe(
      'state: to do → done. Reason: entrou na main pelo PR #701',
    )
    expect(db.task(t2.id)?.agenteId).toBe(bruno.id)
    expect(db.task(t2.id)?.prioridade).toBe('high')
    expect(db.task(t2.id)?.comentarios.at(-1)?.texto).toContain(
      'owner: Paula → Bruno; priority: normal → high',
    )
    expect(db.task(t3.id)?.arquivada).toBe(true)
    expect(JSON.stringify(provider.pedidos.at(-1)?.turnos)).toContain(
      'there is no agent called Ninguém Existe',
    )
  })

  test('with read-only tasks, there is no mover_tarefa', async () => {
    const provider = script([speech('ok')])
    const { db, w, p, motor, novo } = scene(provider)
    const reader = novo('Lodi', 'ler')
    const c = motor.direct(w.id, p.id, reader)
    motor.enqueue(db.createRun({ workspaceId: w.id, agenteId: reader.id, conversaId: c.id, pedido: 'oi' }))
    await motor.idle()
    const names = (provider.pedidos[0]?.ferramentas ?? []).map((f) => f.nome)
    expect(names).toContain('ver_quadro')
    expect(names).not.toContain('mover_tarefa')
  })
})

describe('conta de IA reconectando', () => {
  test('the run waits in the queue and resumes when the account returns, with a single notice for whoever asked', async () => {
    const provider = script([disconnected, disconnected, speech('feito')])
    const { db, w, motor, agente, conversa } = scene(provider)
    const e = db.createRun({
      workspaceId: w.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      pedido: 'oi',
    })
    motor.enqueue(e)
    await motor.idle()
    expect(db.getRun(e.id)?.estado).toBe('queued')
    expect(db.getRun(e.id)?.tentarEm ?? 0).toBeGreaterThan(Date.now() + 60_000)
    for (let i = 0; i < 2; i++) {
      db.updateRun(e.id, { tentarEm: Date.now() - 1 })
      motor.enqueue()
      await motor.idle()
    }
    expect(db.getRun(e.id)?.estado).toBe('ready')
    const said = texts(db, conversa.id)
    expect(said.filter((t) => t.includes('está desconectada'))).toHaveLength(1)
    expect(said.at(-1)).toBe('feito')
    const errors = db.messages(conversa.id).flatMap((m) => m.partes.filter((x) => x.tipo === 'error'))
    expect(errors.map((x) => x.waiting)).toEqual([true])
  })

  test('retorno marcado espera calado', async () => {
    const provider = script([disconnected, speech('feito')])
    const { db, w, motor, agente, conversa } = scene(provider)
    const r = db.createRoutine({
      workspaceId: w.id,
      agenteId: agente.id,
      nome: 'Retorno',
      quando: 'once',
      instrucao: 'confira',
      conversaId: conversa.id,
      proximaEm: Date.now() + 3_600_000,
    })
    const e = db.createRun({
      workspaceId: w.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      rotinaId: r.id,
      pedido: 'confira',
    })
    motor.enqueue(e)
    await motor.idle()
    expect(db.getRun(e.id)?.estado).toBe('queued')
    expect(texts(db, conversa.id)).toEqual([])
  })
})

describe('engine crash', () => {
  test('the return stays in the trace; in the conversation, only for whoever asked and only once', async () => {
    const provider = script([
      () =>
        new Promise<ResponseRecord>(() => {
          // nunca responde: a execução segue "rodando" até a queda simulada
        }),
    ])
    const { db, w, motor, agente, conversa } = scene(provider)
    const r = db.createRoutine({
      workspaceId: w.id,
      agenteId: agente.id,
      nome: 'Retorno',
      quando: 'once',
      instrucao: 'confira',
      conversaId: conversa.id,
      proximaEm: Date.now() + 3_600_000,
    })
    const ofPerson = db.createRun({
      workspaceId: w.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      pedido: 'oi',
    })
    const ofReturn = db.createRun({
      workspaceId: w.id,
      agenteId: agente.id,
      conversaId: conversa.id,
      rotinaId: r.id,
      pedido: 'confira',
    })
    // as duas "caíram": rodando, sem dono e sem lease
    const fall = () => {
      for (const e of [ofPerson, ofReturn]) db.updateRun(e.id, { estado: 'running' })
      motor.hit()
    }
    fall()
    fall()
    const said = texts(db, conversa.id).filter((t) => t.includes('motor foi reiniciado'))
    expect(said).toHaveLength(1)
    for (const e of [ofPerson, ofReturn])
      expect(db.getRun(e.id)?.passos.filter((p) => p.texto.includes('motor foi reiniciado')).length).toBe(2)
    motor.encerra()
  })
})
