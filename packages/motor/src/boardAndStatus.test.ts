import { afterEach, describe, expect, test } from 'bun:test'
import { rmSync } from 'node:fs'
import { Db } from '@broto/db'
import { temporaryFolder } from '@broto/tipos/temporary'
import { Engine } from './engine'
import type { Call, Provider, RequestRecord, ResponseRecord } from './history'
import { isStatusWithoutNews } from './status'
import { visibleTask } from './tools/tasks'

// O time do próprio broto.chat em 16/12/2026: a PM não tinha como ler o quadro e fez a triagem sem
// conferir, e os retornos repetiam "continua parado" a cada 10 ou 20 minutos.

const folders: string[] = []
afterEach(() => {
  for (const p of folders.splice(0)) rmSync(p, { recursive: true, force: true })
})

function script(
  responses: ((p: RequestRecord) => ResponseRecord)[],
): Provider & { pedidos: RequestRecord[] } {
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

function scene(provider: Provider) {
  const dataDir = temporaryFolder('broto-quadro-')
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
  const fresh = (name: string, tasks: 'ler' | 'escrever' = 'ler') =>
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

/** O que as ferramentas devolveram ao agente, em texto. */
const results = (provider: { pedidos: RequestRecord[] }) => JSON.stringify(provider.pedidos.at(-1)?.turnos)

describe('ler o quadro de tarefas', () => {
  test('who sees what: without an owner, their own and those of the same department; the main one sees everything', () => {
    const department = (id: string) => ({ lia: 'produto', bruno: 'engenharia', caio: null })[id]
    const paula = { id: 'paula', setorId: 'produto' }
    expect(visibleTask({ agenteId: null }, paula, department, null)).toBe(true)
    expect(visibleTask({ agenteId: 'paula' }, paula, department, null)).toBe(true)
    expect(visibleTask({ agenteId: 'lia' }, paula, department, null)).toBe(true)
    expect(visibleTask({ agenteId: 'caio' }, paula, department, null)).toBe(true)
    expect(visibleTask({ agenteId: 'bruno' }, paula, department, null)).toBe(false)
    expect(visibleTask({ agenteId: 'bruno' }, paula, department, 'paula')).toBe(true)
    // sem setor, não vê o que é de um setor
    expect(visibleTask({ agenteId: 'lia' }, { id: 'x', setorId: null }, department, null)).toBe(false)
  })

  test('the PM lists the board with owner and state, filters and reads a whole task', async () => {
    const provider = script([
      call('ver_quadro', {}),
      call('ver_quadro', { dono: 'ninguém' }),
      call('ler_tarefa', { numero: 1 }),
      speech('conferi'),
    ])
    const { db, w, p, motor, agente, conversa, novo } = scene(provider)
    const bruno = novo('Bruno', 'escrever')
    const t1 = db.createTask({
      workspaceId: w.id,
      titulo: 'Agente lê o quadro',
      descricao: 'listar e ler pelo número, só leitura',
      agenteId: bruno.id,
      criadaPor: p.id,
      prioridade: 'high',
    })
    db.updateTask(t1.id, {
      estado: 'doing',
      plano: [
        { id: '1', texto: 'ferramenta de listar', feito: true, verificacao: 'teste passa' },
        { id: '2', texto: 'ferramenta de ler', feito: false, verificacao: '' },
      ],
    })
    db.commentTask(t1.id, { autorTipo: 'person', autorId: p.id, texto: 'revisão passa pelo Téo' })
    db.createTask({ workspaceId: w.id, titulo: 'Lista de espera', descricao: '' })
    const old = db.createTask({ workspaceId: w.id, titulo: 'Coisa antiga', descricao: '' })
    db.updateTask(old.id, { arquivada: true })
    motor.enqueue(
      db.createRun({ workspaceId: w.id, agenteId: agente.id, conversaId: conversa.id, pedido: 'triagem' }),
    )
    await motor.idle()
    const list = JSON.stringify(provider.pedidos[1]?.turnos)
    expect(list).toContain('#1 [doing] Agente lê o quadro · owner: Bruno · priority high · plan 1/2')
    expect(list).toContain('#2 [to do] Lista de espera · owner: nobody')
    // arquivada só aparece quando pedem
    expect(list).not.toContain('Coisa antiga')
    const withoutOwner = JSON.stringify(provider.pedidos[2]?.turnos?.at(-1))
    expect(withoutOwner).toContain('Lista de espera')
    expect(withoutOwner).not.toContain('Agente lê o quadro')
    const read = results(provider)
    expect(read).toContain('listar e ler pelo número, só leitura')
    expect(read).toContain('[x] ferramenta de listar (checked: teste passa)')
    expect(read).toContain('[ ] ferramenta de ler')
    expect(read).toContain('Ana: revisão passa pelo Téo')
    expect(read).toContain('Created by Ana')
  })

  test('an agent from another department does not read the task, nor comment on it', async () => {
    const provider = script([
      call('ler_tarefa', { numero: 1 }),
      call('comentar_tarefa', { numero: 1, texto: 'oi' }),
      speech('ok'),
    ])
    const { db, w, motor, agente, conversa, novo } = scene(provider)
    const eng = db.createDepartment(w.id, { nome: 'Engenharia', cor: 'blue' })
    const prod = db.createDepartment(w.id, { nome: 'Produto', cor: 'green' })
    const bruno = novo('Bruno')
    db.updateAgent(bruno.id, { setorId: eng.id })
    db.updateAgent(agente.id, { setorId: prod.id, acessos: { tarefas: 'escrever' } })
    db.createTask({ workspaceId: w.id, titulo: 'Cofre', descricao: 'segredo do setor', agenteId: bruno.id })
    motor.enqueue(
      db.createRun({ workspaceId: w.id, agenteId: agente.id, conversaId: conversa.id, pedido: 'ler' }),
    )
    await motor.idle()
    const r = results(provider)
    expect(r).toContain('there is no task #1 that you can see')
    expect(r).not.toContain('segredo do setor')
    expect(db.tasks(w.id)[0]?.comentarios).toHaveLength(0)
  })

  test('with read-only tasks, the agent has the board read tools and none that change', async () => {
    const provider = script([speech('ok')])
    const { db, w, motor, agente, conversa } = scene(provider)
    motor.enqueue(
      db.createRun({ workspaceId: w.id, agenteId: agente.id, conversaId: conversa.id, pedido: 'oi' }),
    )
    await motor.idle()
    const names = (provider.pedidos[0]?.ferramentas ?? []).map((f) => f.nome)
    expect(names).toContain('ver_quadro')
    expect(names).toContain('ler_tarefa')
    expect(names).not.toContain('criar_tarefa')
    expect(names).not.toContain('comentar_tarefa')
  })
})

describe('speak only when something changes', () => {
  test('a status with nothing new is recognized; one that brings a new fact is not', () => {
    for (const t of [
      'Continua parado: o computador do Davi não responde.',
      'Sigo esperando o Enrick trocar a chave do GitHub.',
      'O GitHub ainda está fora do ar para nós.',
      'Nada mudou desde a última conferida.',
      'Sem novidade na #597.',
      'As tarefas seguem bloqueadas pela máquina.',
    ])
      expect(isStatusWithoutNews(t)).toBe(true)
    for (const t of [
      'O GitHub voltou. Sigo com o PR.',
      'Abri o PR #654, ainda esperando a revisão.',
      'Terminei a #597; continua parado só o deploy.',
      'Bom dia! Vou começar pela #592.',
      '',
      `Continua parado. ${'detalhe '.repeat(120)}`,
    ])
      expect(isStatusWithoutNews(t)).toBe(false)
  })

  test('num retorno, o segundo "continua parado" seguido fica calado; a novidade sai', async () => {
    const provider = script([
      speech('Continua parado: o computador do Davi não responde.'),
      speech('Sigo esperando o computador do Davi voltar.'),
      speech('O computador do Davi voltou. Sigo com a #594.'),
    ])
    const { db, w, motor, agente, conversa } = scene(provider)
    const routine = db.createRoutine({
      workspaceId: w.id,
      agenteId: agente.id,
      nome: 'Retorno',
      quando: 'once',
      instrucao: 'confira',
      conversaId: conversa.id,
      proximaEm: Date.now() + 3_600_000,
    })
    for (let i = 0; i < 3; i++) {
      motor.enqueue(
        db.createRun({
          workspaceId: w.id,
          agenteId: agente.id,
          conversaId: conversa.id,
          rotinaId: routine.id,
          pedido: 'confira',
        }),
      )
      await motor.idle()
    }
    const texts = db
      .messages(conversa.id)
      .filter((m) => m.autorTipo === 'agent')
      .map((m) => m.texto)
    expect(texts).toEqual([
      'Continua parado: o computador do Davi não responde.',
      'O computador do Davi voltou. Sigo com a #594.',
    ])
    expect(db.events(w.id).some((ev) => ev.tipo === 'agente.calou')).toBe(true)
  })

  test('whoever was called by a person always answers, even with nothing new', async () => {
    const provider = script([speech('Continua parado.'), speech('Continua parado, sem resposta do GitHub.')])
    const { db, w, p, motor, agente, conversa } = scene(provider)
    for (const text of ['como está?', 'e agora?']) {
      const m = db.createMessage({ conversaId: conversa.id, autorTipo: 'person', autorId: p.id, texto: text })
      motor.receive({
        workspaceId: w.id,
        agenteId: agente.id,
        tipo: 'message',
        chave: `mensagem:${m.id}`,
        conversaId: conversa.id,
        pessoaId: p.id,
        texto: text,
      })
      await motor.idle()
    }
    const texts = db.messages(conversa.id).filter((m) => m.autorTipo === 'agent')
    expect(texts).toHaveLength(2)
  })
})
