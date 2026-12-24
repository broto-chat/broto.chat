import { describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Db } from '@broto/db'
import { HousekeepingTable } from '@broto/db/housekeeping'
import { type Agent, housekeepingOptions, responseDecision, type Task } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { applyDecision, Housekeeping } from './engineHousekeeping'
import { runAgentInFolder } from './folderHousekeeping'
import {
  AGENT_DEADLINE_MS,
  COMMAND_DELETE_FOLDER,
  COPY_SCRIPT,
  commandRemove,
  commandSaveAndRemove,
  copyDestination,
  copyPrefix,
  type FolderCopy,
  HOUSEKEEP_EVERY_MS,
  readCopies,
  readSpace,
  readTidying,
  SCRIPT_TIDY,
  SPACE_SCRIPT,
  STOP_AFTER_MS,
  taskProblem,
} from './housekeeping'
import { available, TOOLS } from './tools'
import { agentFolder, type Context } from './tools/common'
import { candidatesForReplacement, readJudgment, weekSummary } from './weekHousekeeping'

const HOUR = 60 * 60_000
const DAY = 24 * HOUR

const copy = (d: Partial<FolderCopy> = {}): FolderCopy => ({
  pasta: 'trabalhos/ab12cd34-feat-x',
  git: true,
  sujos: 0,
  semPush: 0,
  commitEm: 0,
  kb: 10,
  ramo: 'feat/x',
  ...d,
})

const task = (d: Partial<Task> = {}) => ({
  estado: 'doing' as Task['estado'],
  arquivada: false,
  agenteId: 'a1',
  atualizadoEm: 0,
  progresso: [],
  plano: [],
  ...d,
})

describe('readCopies', () => {
  test('reads copies and loose folders, and leaves out what is not in trabalhos/', () => {
    const output = [
      'COPIA\ttrabalhos/ab12cd34-feat-x\t2\t1\t1700000000\t512\tfeat/x',
      'SOLTA\ttrabalhos/velha\t40',
      'COPIA\t../fora\t0\t0\t0\t0\tx',
      'COPIA\ttrabalhos/a;rm -rf\t0\t0\t0\t0\tx',
      'lixo',
    ].join('\n')
    expect(readCopies(output)).toEqual([
      {
        pasta: 'trabalhos/ab12cd34-feat-x',
        git: true,
        sujos: 2,
        semPush: 1,
        commitEm: 1_700_000_000_000,
        kb: 512,
        ramo: 'feat/x',
      },
      { pasta: 'trabalhos/velha', git: false, sujos: 0, semPush: 0, commitEm: 0, kb: 40, ramo: '' },
    ])
  })

  test('unable to read the state, counts as unsaved work', () => {
    const [c] = readCopies('COPIA\ttrabalhos/x\t\t\t\t\t')
    expect(c?.sujos).toBe(1)
    expect(c?.semPush).toBe(1)
  })

  test('the prefix is the start of the run id', () => {
    expect(copyPrefix('trabalhos/ab12cd34-feat-x')).toBe('ab12cd34')
  })

  test('the script only reads and cleans worktree records', () => {
    expect(COPY_SCRIPT).not.toMatch(/\brm\b|worktree remove|reset|checkout|clean/)
  })
})

describe('copyDestination', () => {
  const now = 30 * DAY
  const finished = { estado: 'ready' as const, atualizadoEm: now - 2 * DAY }

  test('trabalho rodando: fica', () => {
    expect(copyDestination(copy(), { estado: 'running', atualizadoEm: 0 }, null, now)).toBe('manter')
  })

  test('tarefa ainda aberta: fica, mesmo limpa', () => {
    expect(copyDestination(copy(), finished, { estado: 'review', arquivada: false }, now)).toBe('manter')
  })

  test('acabou há pouco: espera', () => {
    expect(copyDestination(copy(), { estado: 'ready', atualizadoEm: now - HOUR }, null, now)).toBe('manter')
  })

  test('finished, clean and all on the remote: leaves on its own', () => {
    expect(copyDestination(copy(), finished, { estado: 'done', arquivada: false }, now)).toBe('remover')
  })

  test('a complete task with loose work: saves in a commit and leaves, without asking', () => {
    expect(copyDestination(copy({ sujos: 2 }), finished, { estado: 'done', arquivada: false }, now)).toBe(
      'guardar',
    )
    expect(copyDestination(copy({ semPush: 1 }), finished, { estado: 'todo', arquivada: true }, now)).toBe(
      'guardar',
    )
  })

  test('finished with an uncommitted change or a commit without push: pending, never leaves on its own', () => {
    expect(copyDestination(copy({ sujos: 3 }), finished, null, now)).toBe('pendente')
    expect(copyDestination(copy({ semPush: 1 }), finished, null, now)).toBe('pendente')
  })

  test('with no known run, counts the time of the last commit', () => {
    expect(copyDestination(copy({ commitEm: now - DAY }), null, null, now)).toBe('manter')
    expect(copyDestination(copy({ commitEm: now - 8 * DAY }), null, null, now)).toBe('remover')
  })

  test('a loose folder (no .git) is pending', () => {
    expect(copyDestination(copy({ git: false }), finished, null, now)).toBe('pendente')
  })
})

describe('taskProblem', () => {
  const now = 30 * DAY

  test('done, archived or with work running: no problem', () => {
    expect(taskProblem(task({ estado: 'done' }), [], now)).toBeNull()
    expect(taskProblem(task({ arquivada: true }), [], now)).toBeNull()
    expect(taskProblem(task(), [{ estado: 'waiting', atualizadoEm: 0, erro: null }], now)).toBeNull()
  })

  test('in progress with no work running, past the deadline: stalled, with the why', () => {
    const p = taskProblem(
      task({ plano: [{ id: '1', texto: 'x', feito: false, verificacao: '' }] }),
      [{ estado: 'failed', atualizadoEm: now - STOP_AFTER_MS - HOUR, erro: 'limite de uso' }],
      now,
    )
    expect(p?.tipo).toBe('stalled_task')
    expect(p?.motivo).toContain('the last run failed (limite de uso)')
    expect(p?.motivo).toContain('1 open item')
  })

  test('before the deadline it is not stalled', () => {
    expect(taskProblem(task({ atualizadoEm: now - HOUR }), [], now)).toBeNull()
  })

  test('a forgotten review and an assigned task not started become a question for a person', () => {
    expect(taskProblem(task({ estado: 'review', atualizadoEm: now - 4 * DAY }), [], now)?.tipo).toBe(
      'forgotten_task',
    )
    expect(taskProblem(task({ estado: 'todo', atualizadoEm: now - 15 * DAY }), [], now)?.tipo).toBe(
      'forgotten_task',
    )
    expect(taskProblem(task({ estado: 'todo', agenteId: null, atualizadoEm: 0 }), [], now)).toBeNull()
  })
})

test('the card answer becomes a decision only when it is one of the options', () => {
  expect(housekeepingOptions('en').map((o) => responseDecision(o.texto))).toEqual([
    'continue',
    'discontinue',
    'later',
  ])
  expect(housekeepingOptions('pt-BR').map((o) => responseDecision(o.texto))).toEqual([
    'continue',
    'discontinue',
    'later',
  ])
  expect(responseDecision('  continuar ')).toBe('continue')
  expect(responseDecision('acho que sim')).toBeNull()
})

function scene(op: { julga?: (system: string, text: string) => Promise<string> } = {}) {
  const db = new Db()
  const rita = db.createPerson('rita@a.com', 'Rita', 'x')
  db.updatePerson(rita.id, { idioma: 'en' })
  const w = db.createWorkspace('Time', rita.id)
  const fresh = (name: string, extra: Partial<Agent> = {}) =>
    db.createAgent(w.id, {
      nome: name,
      funcao: '',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      responsavelId: rita.id,
      ...extra,
    })
  const seiva = fresh('Seiva')
  db.updateWorkspace(w.id, { ajustes: { principalId: seiva.id } })
  const teo = fresh('Teo', { acessos: { comandos: 'escrever' } })
  const events: Parameters<Db['createEvent']>[0][] = []
  const commands: string[] = []
  let clock = Date.now()
  let scriptOutput = ''
  const spaces = new Map<string, string>()
  const posted: { conversaId: string; agenteId: string; texto: string }[] = []
  const z = new Housekeeping({
    db,
    recebe: (d) => events.push(d),
    direta: (_w, personId, agent) => ({ id: `dm:${personId}:${agent.id}` }),
    roda: async (a, command) => {
      commands.push(command)
      if (command === SPACE_SCRIPT) return { codigo: 0, saida: spaces.get(a.id) ?? '' }
      return { codigo: 0, saida: command === COPY_SCRIPT ? scriptOutput : '' }
    },
    posta: (conversationId, agent, text) =>
      posted.push({ conversaId: conversationId, agenteId: agent.id, texto: text }),
    ...(op.julga
      ? {
          julga: (_a: Agent, system: string, text: string) => op.julga?.(system, text) ?? Promise.resolve(''),
        }
      : {}),
    agora: () => clock,
  })
  return {
    db,
    tab: new HousekeepingTable(db),
    w,
    rita,
    seiva,
    teo,
    z,
    eventos: events,
    comandos: commands,
    postadas: posted,
    espaco: (agentId: string, kb: { trabalhos?: number; pasta: number; livre: number; total: number }) => {
      spaces.set(agentId, `ESPACO\t${kb.trabalhos ?? 0}\t${kb.pasta}\t0\t${kb.livre}\t${kb.total}`)
    },
    avanca: (ms: number) => {
      clock += ms
    },
    get agora() {
      return clock
    },
    roteiro: (s: string) => {
      scriptOutput = s
    },
  }
}

describe('Zeladoria', () => {
  test("creates the janitor once, with the right hand's brain", async () => {
    const x = scene()
    await x.z.housekeep(x.w.id)
    await x.z.housekeep(x.w.id)
    const housekeepers = x.db.agents(x.w.id).filter((a) => a.funcao === 'Housekeeping')
    expect(housekeepers.map((a) => a.nome)).toEqual(['Zeca'])
    expect(x.db.workspace(x.w.id)?.ajustes.zeladoria?.agenteId).toBe(housekeepers[0]?.id)
    expect(housekeepers[0]?.provedor).toBe(x.seiva.provedor)
  })

  test('a Portuguese speaking owner gets the janitor in Portuguese', async () => {
    const x = scene()
    x.db.updatePerson(x.rita.id, { idioma: 'pt-BR' })
    await x.z.housekeep(x.w.id)
    const id = x.db.workspace(x.w.id)?.ajustes.zeladoria?.agenteId as string
    expect(x.db.agent(id)?.funcao).toBe('Zeladoria')
    expect(x.db.agent(id)?.instrucoes).toContain('organização do time')
  })

  test('a janitor archived by a person turns off the housekeeping', async () => {
    const x = scene()
    await x.z.housekeep(x.w.id)
    const id = x.db.workspace(x.w.id)?.ajustes.zeladoria?.agenteId as string
    x.db.updateAgent(id, { arquivado: true })
    expect(await x.z.housekeep(x.w.id)).toBeNull()
    expect(x.db.workspace(x.w.id)?.ajustes.zeladoria).toEqual({ ligada: false, agenteId: null })
    expect(x.db.agents(x.w.id).some((a) => a.funcao === 'Housekeeping')).toBe(false)
  })

  test('stalled task: a note to the owner, after the deadline the question goes to the person', async () => {
    const x = scene()
    const t = x.db.createTask({
      workspaceId: x.w.id,
      titulo: 'Arrumar o login',
      agenteId: x.teo.id,
      criadaPor: x.rita.id,
    })
    x.db.updateTask(t.id, { estado: 'doing' })
    x.avanca(STOP_AFTER_MS + HOUR)
    const r1 = await x.z.housekeep(x.w.id)
    expect(r1?.cutucados).toBe(1)
    expect(x.eventos.at(-1)).toMatchObject({ agenteId: x.teo.id, tipo: 'task', tarefaId: t.id })
    expect(x.eventos.at(-1)?.texto).toContain('task #1 (Arrumar o login)')

    // outra passada antes do prazo não insiste
    await x.z.housekeep(x.w.id)
    expect(x.eventos).toHaveLength(1)

    x.avanca(AGENT_DEADLINE_MS + HOUR)
    const r2 = await x.z.housekeep(x.w.id)
    expect(r2?.perguntados).toBe(1)
    const zeca = x.db.workspace(x.w.id)?.ajustes.zeladoria?.agenteId
    const request = x.eventos.at(-1)
    expect(request).toMatchObject({ agenteId: zeca, tipo: 'routine', pessoaId: x.rita.id })
    expect(request?.conversaId).toBe(`dm:${x.rita.id}:${zeca}`)
    const finding = x.tab.byKey(x.w.id, `tarefa:${t.id}`)
    expect(finding?.estado).toBe('asked')
    expect(request?.texto).toContain(finding?.pergunta as string)

    // perguntado: espera a pessoa, não pergunta de novo
    x.avanca(HOUSEKEEP_EVERY_MS)
    await x.z.housekeep(x.w.id)
    expect(x.eventos).toHaveLength(2)
  })

  test('stalled tasks wake gradually: two per round, one per agent', async () => {
    const x = scene()
    const bia = x.db.createAgent(x.w.id, {
      nome: 'Bia',
      funcao: '',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      responsavelId: x.rita.id,
    })
    for (const [title, agentId] of [
      ['A', x.teo.id],
      ['B', x.teo.id],
      ['C', bia.id],
      ['D', bia.id],
    ] as const) {
      const t = x.db.createTask({
        workspaceId: x.w.id,
        titulo: title,
        agenteId: agentId,
        criadaPor: x.rita.id,
      })
      x.db.updateTask(t.id, { estado: 'doing' })
    }
    x.avanca(STOP_AFTER_MS + HOUR)
    const r1 = await x.z.housekeep(x.w.id)
    expect(r1?.cutucados).toBe(2)
    expect(new Set(x.eventos.map((e) => e.agenteId))).toEqual(new Set([x.teo.id, bia.id]))
    expect(r1?.perguntados).toBe(0)

    x.avanca(HOUSEKEEP_EVERY_MS)
    const r2 = await x.z.housekeep(x.w.id)
    expect(r2?.cutucados).toBe(2)
    expect(new Set(x.eventos.map((e) => e.tarefaId)).size).toBe(4)

    x.avanca(HOUSEKEEP_EVERY_MS)
    expect((await x.z.housekeep(x.w.id))?.cutucados).toBe(0)
  })

  test('the run from the nudge itself does not reset the deadline: a note, then the question', async () => {
    const x = scene()
    const t = x.db.createTask({ workspaceId: x.w.id, titulo: 'X', agenteId: x.teo.id, criadaPor: x.rita.id })
    x.db.updateTask(t.id, { estado: 'doing' })
    x.avanca(STOP_AFTER_MS + HOUR)
    expect((await x.z.housekeep(x.w.id))?.cutucados).toBe(1)

    const e = x.db.createRun({ workspaceId: x.w.id, agenteId: x.teo.id, pedido: 'recado', tarefaId: t.id })
    x.avanca(HOUSEKEEP_EVERY_MS)
    expect((await x.z.housekeep(x.w.id))?.resolvidos).toBe(0)
    x.db.updateRun(e.id, { estado: 'ready' })
    x.db.updateTask(t.id, { estado: 'doing' })

    x.avanca(STOP_AFTER_MS + HOUR)
    expect((await x.z.housekeep(x.w.id))?.cutucados).toBe(0)
    expect(x.eventos).toHaveLength(1)

    x.avanca(AGENT_DEADLINE_MS)
    expect((await x.z.housekeep(x.w.id))?.perguntados).toBe(1)
  })

  test('a task that moved again resolves the finding', async () => {
    const x = scene()
    const t = x.db.createTask({ workspaceId: x.w.id, titulo: 'X', agenteId: x.teo.id })
    x.db.updateTask(t.id, { estado: 'doing' })
    x.avanca(STOP_AFTER_MS + HOUR)
    await x.z.housekeep(x.w.id)
    x.db.updateTask(t.id, { estado: 'done' })
    const r = await x.z.housekeep(x.w.id)
    expect(r?.resolvidos).toBe(1)
    expect(x.tab.byKey(x.w.id, `tarefa:${t.id}`)?.estado).toBe('resolved')
  })

  test('a clean copy pushed with finished work leaves on its own; with unsaved work, it becomes a note', async () => {
    const x = scene()
    const e1 = x.db.createRun({ workspaceId: x.w.id, agenteId: x.teo.id, pedido: 'a' })
    const e2 = x.db.createRun({ workspaceId: x.w.id, agenteId: x.teo.id, pedido: 'b' })
    x.db.updateRun(e1.id, { estado: 'ready' })
    x.db.updateRun(e2.id, { estado: 'ready' })
    const clear = `trabalhos/${e1.id.slice(0, 8)}-feat-a`
    const dirty = `trabalhos/${e2.id.slice(0, 8)}-feat-b`
    x.roteiro([`COPIA\t${clear}\t0\t0\t0\t100\tfeat/a`, `COPIA\t${dirty}\t2\t0\t0\t100\tfeat/b`].join('\n'))
    x.avanca(2 * DAY)
    const r = await x.z.housekeep(x.w.id)
    expect(r?.removidas).toEqual([clear])
    expect(
      x.comandos.some(
        (c) => c.includes(`'${clear}'`) && c.includes('worktree remove') && !c.includes('--force'),
      ),
    ).toBe(true)
    expect(x.comandos.some((c) => c.includes(dirty) && c.includes('worktree remove'))).toBe(false)
    expect(x.eventos.at(-1)).toMatchObject({ agenteId: x.teo.id, tipo: 'routine' })
    expect(x.eventos.at(-1)?.texto).toContain(dirty)
    expect(x.tab.byKey(x.w.id, `copia:${x.teo.id}:${dirty}`)?.estado).toBe('nudged')
  })

  test('an agent without a terminal has no copies to check', async () => {
    const x = scene()
    x.db.updateAgent(x.teo.id, { acessos: { comandos: 'nenhum' } })
    await x.z.housekeep(x.w.id)
    expect(x.comandos.filter((c) => c === COPY_SCRIPT)).toEqual([])
  })

  test('discontinuing a copy saves it in a commit and removes the folder on the next pass', async () => {
    const x = scene()
    const e = x.db.createRun({ workspaceId: x.w.id, agenteId: x.teo.id, pedido: 'a' })
    x.db.updateRun(e.id, { estado: 'failed' })
    const folder = `trabalhos/${e.id.slice(0, 8)}-feat-c`
    x.roteiro(`COPIA\t${folder}\t1\t0\t0\t100\tfeat/c`)
    x.avanca(2 * DAY)
    await x.z.housekeep(x.w.id)
    const a = x.tab.byKey(x.w.id, `copia:${x.teo.id}:${folder}`)
    if (!a) throw new Error('sem achado')
    x.tab.change(a.id, { estado: 'asked', pergunta: 'p' })
    const zeca = x.db.workspace(x.w.id)?.ajustes.zeladoria?.agenteId as string
    applyDecision({ db: x.db, recebe: () => {} }, x.tab.finding(a.id) as never, 'discontinue', {
      pessoaId: x.rita.id,
      agenteId: zeca,
    })
    const r = await x.z.housekeep(x.w.id)
    expect(r?.guardadas).toEqual([folder])
    expect(x.comandos.some((c) => c.includes("commit -q --no-verify -m 'wip: saved by housekeeping'"))).toBe(
      true,
    )
    expect(x.tab.finding(a.id)?.estado).toBe('resolved')
  })
})

describe('aplicaDecisao', () => {
  const prepare = () => {
    const x = scene()
    const t = x.db.createTask({
      workspaceId: x.w.id,
      titulo: 'Relatório',
      agenteId: x.teo.id,
      criadaPor: x.rita.id,
    })
    const a = x.tab.doOpen({
      workspaceId: x.w.id,
      tipo: 'stalled_task',
      chave: `tarefa:${t.id}`,
      tarefaId: t.id,
      agenteId: x.teo.id,
      pasta: null,
      motivo: 'parou',
    })
    const events: unknown[] = []
    const apply = (d: 'continue' | 'discontinue' | 'later') =>
      applyDecision({ db: x.db, recebe: (e) => events.push(e), agora: x.agora }, a, d, {
        pessoaId: x.rita.id,
        agenteId: x.seiva.id,
      })
    return { x, t, a, eventos: events, aplica: apply }
  }

  test('discontinuing archives the task with a comment from whoever decided', () => {
    const { x, t, a, aplica } = prepare()
    expect(aplica('discontinue')).toContain('discontinued')
    const after = x.db.task(t.id)
    expect(after?.arquivada).toBe(true)
    expect(after?.comentarios.at(-1)?.texto).toContain('decision of Rita')
    expect(x.tab.finding(a.id)).toMatchObject({ estado: 'resolved', decisao: 'discontinue' })
  })

  test('continuing returns it to the agent and gives slack before looking again', () => {
    const { x, a, eventos, aplica } = prepare()
    aplica('continue')
    expect(eventos).toHaveLength(1)
    expect(eventos[0]).toMatchObject({ agenteId: x.teo.id, tipo: 'task' })
    const after = x.tab.finding(a.id)
    expect(after?.estado).toBe('nudged')
    expect((after?.ate ?? 0) - x.agora).toBeGreaterThan(2 * DAY)
  })

  test('depois fica quieto por duas semanas', () => {
    const { x, a, eventos, aplica } = prepare()
    aplica('later')
    expect(eventos).toHaveLength(0)
    expect(x.tab.finding(a.id)?.estado).toBe('snoozed')
    expect((x.tab.finding(a.id)?.ate ?? 0) - x.agora).toBe(14 * DAY)
  })
})

describe('decidir_zeladoria', () => {
  const tool = TOOLS.find((f) => f.nome === 'decidir_zeladoria')
  const prepare = async () => {
    const x = scene()
    await x.z.housekeep(x.w.id)
    const zeca = x.db.agent(x.db.workspace(x.w.id)?.ajustes.zeladoria?.agenteId as string) as Agent
    const t = x.db.createTask({ workspaceId: x.w.id, titulo: 'Relatório', agenteId: x.teo.id })
    const a = x.tab.doOpen({
      workspaceId: x.w.id,
      tipo: 'forgotten_task',
      chave: `tarefa:${t.id}`,
      tarefaId: t.id,
      agenteId: x.teo.id,
      pasta: null,
      motivo: 'esquecida',
    })
    x.tab.change(a.id, { estado: 'asked', pergunta: 'A tarefa #1 parou. O que faço com ela?' })
    const getRun = x.db.createRun({ workspaceId: x.w.id, agenteId: zeca.id, pedido: 'zeladoria' })
    const folder = temporaryFolder('broto-zeladoria-')
    const ctx = (agent: Agent) =>
      ({
        db: x.db,
        agente: agent,
        execucao: getRun,
        pasta: folder,
        avisa: () => {},
        partes: [],
        enfileira: () => {},
        recebe: () => {},
      }) as unknown as Context
    const card = (question: string, options: string[], response: string) => {
      const app = x.db.createApproval({
        workspaceId: x.w.id,
        execucaoId: getRun.id,
        agenteId: zeca.id,
        conversaId: null,
        ferramenta: 'perguntar',
        argumentos: { pergunta: question, opcoes: options, outra: false },
        chamadaId: `c${Math.random()}`,
        titulo: question,
        resumo: '',
        risco: 'low',
        motivo: '',
        liberavel: false,
      })
      x.db.replyApproval(app.id, response)
      x.db.decide(app.id, 'approved', x.rita.id)
    }
    const clear = () => rmSync(folder, { recursive: true, force: true })
    return { x, zeca, t, a, ctx, cartao: card, limpa: clear }
  }

  test('only the janitor receives and uses the tool', async () => {
    const { x, a, ctx, limpa } = await prepare()
    expect(available(x.teo.acessos).some((f) => f.nome === 'decidir_zeladoria')).toBe(false)
    expect(available(x.seiva.acessos).some((f) => f.nome === 'decidir_zeladoria')).toBe(false)
    const zeca = x.db.agent(x.db.workspace(x.w.id)?.ajustes.zeladoria?.agenteId as string) as Agent
    expect(available(zeca.acessos).some((f) => f.nome === 'decidir_zeladoria')).toBe(true)
    await expect(tool?.executa(ctx(x.teo), { achado: a.id }) as Promise<unknown>).rejects.toThrow(
      'only the team housekeeper',
    )
    limpa()
  })

  test('without an answer on the right card, nothing changes', async () => {
    const { x, zeca, a, ctx, cartao, limpa } = await prepare()
    // pergunta com outro texto: não vale para este achado
    cartao(
      'Outra coisa?',
      housekeepingOptions('en').map((o) => o.texto),
      'Descontinuar',
    )
    await expect(tool?.executa(ctx(zeca), { achado: a.id }) as Promise<unknown>).rejects.toThrow(
      'no answer yet',
    )
    expect(x.tab.finding(a.id)?.estado).toBe('asked')
    limpa()
  })

  test('options swapped by the model do not count', async () => {
    const { zeca, a, ctx, cartao, limpa } = await prepare()
    cartao('A tarefa #1 parou. O que faço com ela?', ['Sim', 'Não'], 'Sim')
    await expect(tool?.executa(ctx(zeca), { achado: a.id }) as Promise<unknown>).rejects.toThrow(
      'no answer yet',
    )
    limpa()
  })

  test('applies the answer the person tapped', async () => {
    const { x, zeca, t, a, ctx, cartao, limpa } = await prepare()
    cartao(
      'A tarefa #1 parou. O que faço com ela?',
      housekeepingOptions('en').map((o) => o.texto),
      'Descontinuar',
    )
    const r = await tool?.executa(ctx(zeca), { achado: a.id })
    expect(String(r)).toContain('discontinued')
    expect(x.db.task(t.id)?.arquivada).toBe(true)
    // de novo: já decidido, nada muda
    expect(String(await tool?.executa(ctx(zeca), { achado: a.id }))).toContain('not waiting for a decision')
    limpa()
  })
})

describe('script on the real folder', () => {
  const git = (cwd: string, ...args: string[]) => {
    const r = Bun.spawnSync(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd })
    if (r.exitCode !== 0) throw new Error(r.stderr.toString())
    return r.stdout.toString().trim()
  }

  test('lists, removes the clean copy and saves the dirty one in a commit on the branch', async () => {
    const dataDir = temporaryFolder('broto-zeladoria-git-')
    try {
      const db = new Db()
      const rita = db.createPerson('r@a.com', 'Rita', 'x')
      const w = db.createWorkspace('T', rita.id)
      const teo = db.createAgent(w.id, {
        nome: 'Teo',
        funcao: '',
        cor: 'ouro',
        instrucoes: '',
        provedor: 'demo',
        modelo: 'demo',
      })
      const folder = agentFolder(dataDir, teo.id)
      const remote = join(dataDir, 'remoto.git')
      mkdirSync(remote, { recursive: true })
      git(remote, 'init', '-q', '--bare', '-b', 'main')
      const mirror = join(folder, 'compartilhada', 'repos', 'app')
      mkdirSync(mirror, { recursive: true })
      git(mirror, 'init', '-q', '-b', 'main')
      writeFileSync(join(mirror, 'a.txt'), 'a')
      git(mirror, 'add', '.')
      git(mirror, 'commit', '-q', '-m', 'um')
      git(mirror, 'remote', 'add', 'origin', remote)
      git(mirror, 'push', '-q', 'origin', 'main')
      git(
        mirror,
        'worktree',
        'add',
        '-q',
        '-b',
        'feat/limpa',
        join(folder, 'trabalhos', 'aaaa1111-feat-limpa'),
        'main',
      )
      git(
        mirror,
        'worktree',
        'add',
        '-q',
        '-b',
        'feat/suja',
        join(folder, 'trabalhos', 'bbbb2222-feat-suja'),
        'main',
      )
      writeFileSync(join(folder, 'trabalhos', 'bbbb2222-feat-suja', 'b.txt'), 'b')

      const exec = runAgentInFolder({ db, dataDir })
      const list = await exec(teo, COPY_SCRIPT)
      const copies = readCopies(list?.saida ?? '')
      expect(copies.map((c) => [c.pasta, c.sujos, c.semPush])).toEqual([
        ['trabalhos/aaaa1111-feat-limpa', 0, 0],
        ['trabalhos/bbbb2222-feat-suja', 1, 0],
      ])

      expect((await exec(teo, commandRemove('trabalhos/bbbb2222-feat-suja')))?.codigo).not.toBe(0)
      expect(existsSync(join(folder, 'trabalhos', 'bbbb2222-feat-suja', 'b.txt'))).toBe(true)

      expect((await exec(teo, commandRemove('trabalhos/aaaa1111-feat-limpa')))?.codigo).toBe(0)
      expect(existsSync(join(folder, 'trabalhos', 'aaaa1111-feat-limpa'))).toBe(false)

      expect((await exec(teo, commandSaveAndRemove('trabalhos/bbbb2222-feat-suja')))?.codigo).toBe(0)
      expect(existsSync(join(folder, 'trabalhos', 'bbbb2222-feat-suja'))).toBe(false)
      expect(git(mirror, 'show', 'feat/suja:b.txt')).toBe('b')
      expect(git(mirror, 'log', '-1', '--format=%s', 'feat/suja')).toBe('wip: saved by housekeeping')

      const dead = join(folder, 'compartilhada', 'repos', 'morto')
      mkdirSync(dead, { recursive: true })
      git(dead, 'init', '-q', '-b', 'main')
      writeFileSync(join(dead, 'm.txt'), 'm')
      git(dead, 'add', '.')
      git(dead, 'commit', '-q', '-m', 'm')
      git(dead, 'remote', 'add', 'origin', remote)
      git(dead, 'push', '-q', 'origin', 'main:morto')
      git(dead, 'branch', '-q', '-u', 'origin/morto')
      git(dead, 'update-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/morto')
      for (const f of ['HEAD', 'index', 'FETCH_HEAD']) {
        const target = join(dead, '.git', f)
        if (!existsSync(target)) writeFileSync(target, '')
        Bun.spawnSync(['touch', '-t', '202001010000', target])
      }

      const tidied = readTidying((await exec(teo, SCRIPT_TIDY))?.saida ?? '')
      expect(tidied.ramos).toEqual(['app:feat/limpa'])
      expect(tidied.clones.map((c) => c.pasta)).toEqual(['compartilhada/repos/morto'])
      expect(existsSync(dead)).toBe(false)
      expect(existsSync(mirror)).toBe(true)
      expect(git(mirror, 'branch', '--list', 'feat/suja')).toContain('feat/suja')
    } finally {
      rmSync(dataDir, { recursive: true, force: true })
    }
  }, 30_000)
})

test('whoever created the task and left the team does not get the question: it goes to whoever looks after the janitor', async () => {
  const x = scene()
  x.db.addMember(x.w.id, x.rita.id, 'owner')
  const ex = x.db.createPerson('ex@a.com', 'Ex', 'x')
  const t = x.db.createTask({ workspaceId: x.w.id, titulo: 'Velha', agenteId: x.teo.id, criadaPor: ex.id })
  x.db.updateTask(t.id, { estado: 'review' })
  x.avanca(4 * DAY)
  await x.z.housekeep(x.w.id)
  expect(x.eventos.at(-1)?.pessoaId).toBe(x.rita.id)
})

describe('storage, brain and archived folders', () => {
  const GB = 1024 * 1024

  test('reads the space script measurement', () => {
    expect(readSpace('ESPACO\t10\t200\t30\t4000\t9000')).toEqual({
      trabalhosKb: 10,
      pastaKb: 200,
      compartilhadaKb: 30,
      livreKb: 4000,
      totalKb: 9000,
    })
    expect(readSpace('nada')).toBeNull()
  })

  test('the space script only measures', () => {
    expect(SPACE_SCRIPT).not.toMatch(/\brm\b|worktree|-delete/)
  })

  test('measures each folder at most every 6 hours', async () => {
    const x = scene()
    x.espaco(x.teo.id, { pasta: 100, livre: 100 * GB, total: 200 * GB })
    await x.z.housekeep(x.w.id)
    expect(x.tab.measurement(x.teo.id)?.pastaKb).toBe(100)
    const before = x.comandos.filter((c) => c === SPACE_SCRIPT).length
    x.avanca(HOUR)
    await x.z.housekeep(x.w.id)
    const after = x.comandos.filter((c) => c === SPACE_SCRIPT).length
    expect(after - before).toBe(2)
  })

  test('tight disk becomes one notice a day for whoever looks after it, with what takes the most', async () => {
    const x = scene()
    x.espaco(x.teo.id, { trabalhos: 3 * GB, pasta: 8 * GB, livre: 2 * GB, total: 100 * GB })
    const r = await x.z.housekeep(x.w.id)
    expect(r?.avisos).toBe(1)
    expect(x.postadas[0]?.texto).toContain('The disk of this server has 2,0 GB free (2%)')
    expect(x.postadas[0]?.texto).toContain('Teo, 8,0 GB (3,0 GB in work copies)')
    expect(x.postadas[0]?.conversaId).toContain(`dm:${x.rita.id}:`)
    x.avanca(HOUR)
    await x.z.housekeep(x.w.id)
    expect(x.postadas).toHaveLength(1)
    x.espaco(x.teo.id, { pasta: GB, livre: 60 * GB, total: 100 * GB })
    x.avanca(7 * HOUR)
    await x.z.housekeep(x.w.id)
    expect(x.tab.byKey(x.w.id, 'disco:servidor')?.estado).toBe('resolved')
  })

  test('a Portuguese team reads the disk notice whole in Portuguese', async () => {
    const x = scene()
    x.db.updatePerson(x.rita.id, { idioma: 'pt-BR' })
    x.espaco(x.teo.id, { pasta: 8 * GB, livre: 2 * GB, total: 100 * GB })
    await x.z.housekeep(x.w.id)
    expect(x.postadas[0]?.texto).toContain('O disco deste servidor tem 2,0 GB livres (2%)')
    expect(x.postadas[0]?.texto).not.toContain('this server')
  })

  test('a Portuguese team gets the brain reason whole in Portuguese', async () => {
    const x = scene()
    x.db.updatePerson(x.rita.id, { idioma: 'pt-BR' })
    x.db.createPage({
      workspaceId: x.w.id,
      slug: 'vazia',
      titulo: 'Vazia',
      corpo: '',
      autorTipo: 'person',
      autorId: x.rita.id,
    })
    await x.z.housekeep(x.w.id)
    expect(x.tab.byKey(x.w.id, 'brain')?.motivo).toBe('o cérebro do time tem 1 nota vazia')
  })

  test('fixing the notes resolves the brain finding', async () => {
    const x = scene()
    const page = x.db.createPage({
      workspaceId: x.w.id,
      slug: 'vazia',
      titulo: 'Vazia',
      corpo: '',
      autorTipo: 'person',
      autorId: x.rita.id,
    })
    await x.z.housekeep(x.w.id)
    expect(x.tab.byKey(x.w.id, 'brain')?.estado).not.toBe('resolved')
    x.db.deletePage(page.id)
    x.avanca(HOUR)
    await x.z.housekeep(x.w.id)
    expect(x.tab.byKey(x.w.id, 'brain')?.estado).toBe('resolved')
  })

  test('a brain with an empty note gets one notice a week', async () => {
    const x = scene()
    x.db.createPage({
      workspaceId: x.w.id,
      slug: 'vazia',
      titulo: 'Vazia',
      corpo: '',
      autorTipo: 'person',
      autorId: x.rita.id,
    })
    await x.z.housekeep(x.w.id)
    expect(x.postadas.at(-1)?.texto).toContain('1 empty note.')
    x.avanca(2 * DAY)
    await x.z.housekeep(x.w.id)
    expect(x.postadas.filter((p) => p.texto.includes('team brain'))).toHaveLength(1)
  })

  test('an agent folder archived a month ago: the janitor asks, and discontinuing deletes', async () => {
    const x = scene()
    const old = x.db.createAgent(x.w.id, {
      nome: 'Rui',
      funcao: '',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      responsavelId: x.rita.id,
    })
    x.db.updateAgent(old.id, { arquivado: true, estado: 'sleeping' })
    x.espaco(old.id, { pasta: 2 * GB, livre: 100 * GB, total: 200 * GB })
    await x.z.housekeep(x.w.id)
    expect(x.tab.byKey(x.w.id, `pasta:${old.id}`)).toBeNull()

    x.avanca(31 * DAY)
    await x.z.housekeep(x.w.id)
    const a = x.tab.byKey(x.w.id, `pasta:${old.id}`)
    expect(a?.estado).toBe('asked')
    expect(a?.pergunta).toContain('Rui was archived 31 days ago and the folder still takes 2,0 GB')
    expect(x.comandos.includes(COMMAND_DELETE_FOLDER)).toBe(false)

    const zeca = x.db.workspace(x.w.id)?.ajustes.zeladoria?.agenteId as string
    applyDecision({ db: x.db, recebe: () => {} }, a as never, 'discontinue', {
      pessoaId: x.rita.id,
      agenteId: zeca,
    })
    const r = await x.z.housekeep(x.w.id)
    expect(r?.apagadas).toEqual(['Rui'])
    expect(x.comandos.includes(COMMAND_DELETE_FOLDER)).toBe(true)
    expect(x.tab.measurement(old.id)).toBeNull()
  })

  test('continuing on an archived folder keeps it for 90 days', () => {
    const x = scene()
    const a = x.tab.doOpen({
      workspaceId: x.w.id,
      tipo: 'archived_folder',
      chave: 'pasta:x',
      tarefaId: null,
      agenteId: x.teo.id,
      pasta: null,
      motivo: 'm',
    })
    applyDecision({ db: x.db, recebe: () => {}, agora: x.agora }, a, 'continue', {
      pessoaId: x.rita.id,
      agenteId: x.seiva.id,
    })
    expect(x.tab.finding(a.id)).toMatchObject({ estado: 'snoozed', decisao: 'continue' })
    expect((x.tab.finding(a.id)?.ate ?? 0) - x.agora).toBe(90 * DAY)
  })
})

describe('judgment and weekly summary', () => {
  test('reads the judgment only with a number that was among the candidates', () => {
    expect(readJudgment('{"substituidaPor": 14, "porque": "faz o mesmo login."}', [14, 15])).toEqual({
      substituidaPor: 14,
      porque: 'faz o mesmo login.',
    })
    expect(readJudgment('{"substituidaPor": 99, "porque": "x"}', [14])).toBeNull()
    expect(readJudgment('{"substituidaPor": null, "porque": ""}', [14])).toBeNull()
    expect(readJudgment('não sei', [14])).toBeNull()
  })

  test('candidates: other tasks created later and touched in the last month', () => {
    const now = 100 * DAY
    const base = { titulo: 't', descricao: '', estado: 'todo' as const, arquivada: false }
    const c = candidatesForReplacement(
      { id: 'p', criadoEm: 50 * DAY },
      [
        { id: 'p', numero: 1, criadoEm: 50 * DAY, atualizadoEm: now, ...base },
        { id: 'a', numero: 2, criadoEm: 60 * DAY, atualizadoEm: now - DAY, ...base },
        { id: 'b', numero: 3, criadoEm: 10 * DAY, atualizadoEm: now, ...base },
        { id: 'c', numero: 4, criadoEm: 60 * DAY, atualizadoEm: now - 40 * DAY, ...base },
      ],
      now,
    )
    expect(c.map((t) => t.numero)).toEqual([2])
  })

  test('stalled task replaced: the question says which one took its place', async () => {
    const requests: string[] = []
    const x = scene({
      julga: async (_s, text) => {
        requests.push(text)
        return '{"substituidaPor": 2, "porque": "o login novo cobre o mesmo pedido"}'
      },
    })
    x.db.updateAgent(x.seiva.id, { provedor: 'anthropic', modelo: 'claude-sonnet-5-5' })
    const old = x.db.createTask({
      workspaceId: x.w.id,
      titulo: 'Login antigo',
      agenteId: x.teo.id,
      criadaPor: x.rita.id,
    })
    x.db.updateTask(old.id, { estado: 'review' })
    x.db.createTask({ workspaceId: x.w.id, titulo: 'Login novo', agenteId: x.teo.id })
    x.avanca(4 * DAY)
    await x.z.housekeep(x.w.id)
    expect(requests[0]).toContain('Stalled task: #1')
    expect(requests[0]).toContain('#2 [todo] Login novo')
    const a = x.tab.byKey(x.w.id, `tarefa:${old.id}`)
    expect(a?.pergunta).toContain(
      'It looks like #2 (Login novo) took its place: o login novo cobre o mesmo pedido.',
    )
    expect(x.eventos.at(-1)?.texto).toContain(a?.pergunta as string)
  })

  test('without a reliable judgment, asks the simple way', async () => {
    const x = scene({ julga: async () => 'talvez' })
    x.db.updateAgent(x.seiva.id, { provedor: 'anthropic', modelo: 'claude-sonnet-5-5' })
    const t = x.db.createTask({ workspaceId: x.w.id, titulo: 'X', agenteId: x.teo.id, criadaPor: x.rita.id })
    x.db.updateTask(t.id, { estado: 'review' })
    x.db.createTask({ workspaceId: x.w.id, titulo: 'Y', agenteId: x.teo.id })
    x.avanca(4 * DAY)
    await x.z.housekeep(x.w.id)
    expect(x.tab.byKey(x.w.id, `tarefa:${t.id}`)?.pergunta).toMatch(
      /nobody looked\. What should I do with it\?$/,
    )
  })

  test('tarefa apagada resolve o achado dela', async () => {
    const x = scene()
    const t = x.db.createTask({ workspaceId: x.w.id, titulo: 'X', agenteId: x.teo.id })
    x.db.updateTask(t.id, { estado: 'doing' })
    x.avanca(STOP_AFTER_MS + HOUR)
    await x.z.housekeep(x.w.id)
    expect(x.tab.byKey(x.w.id, `tarefa:${t.id}`)?.estado).toBe('nudged')
    x.db.deleteTask(t.id)
    await x.z.housekeep(x.w.id)
    expect(x.tab.byKey(x.w.id, `tarefa:${t.id}`)?.estado).toBe('resolved')
  })

  test('the summary says what was cleaned and decided, and disappears when nothing happened', () => {
    const text = weekSummary(
      [
        {
          tipo: 'zeladoria.limpeza',
          dados: { removidas: ['a'], guardadas: ['b'], ramos: ['r'], clones: [{ kb: 2 * 1024 * 1024 }] },
        },
        { tipo: 'zeladoria.decisao', dados: { decisao: 'discontinue' } },
        { tipo: 'zeladoria.decisao', dados: { decisao: 'later' } },
      ],
      [{ estado: 'asked' }, { estado: 'nudged' }],
    )
    expect(text).toContain(
      'Cleaned on my own: 2 work copies, 1 branch already on the remote, 1 unused clone (2,0 GB).',
    )
    expect(text).toContain('Team decisions: 1 discontinued, 1 for later.')
    expect(text).toContain('Open: 1 waiting for a decision, 1 with the agents.')
    expect(weekSummary([], [])).toBeNull()
  })

  test('a Portuguese speaker reads the week summary whole in Portuguese', () => {
    const text = weekSummary(
      [
        { tipo: 'zeladoria.limpeza', dados: { removidas: ['a'], ramos: ['r', 's'] } },
        { tipo: 'zeladoria.decisao', dados: { decisao: 'discontinue' } },
      ],
      [{ estado: 'asked' }],
      'pt-BR',
    )
    expect(text).not.toMatch(/Cleaned|Team decisions|Open:|copy|branch/)
  })

  test('a week after the janitor joins, it sends the summary once', async () => {
    const x = scene()
    await x.z.housekeep(x.w.id)
    x.db.register({
      workspaceId: x.w.id,
      tipo: 'zeladoria.limpeza',
      atorTipo: 'system',
      atorId: null,
      resumo: 'limpou',
      dados: { removidas: ['a', 'b'] },
    })
    x.avanca(8 * DAY)
    await x.z.housekeep(x.w.id)
    const summaries = x.postadas.filter((p) => p.texto.startsWith('The organization week'))
    expect(summaries).toHaveLength(1)
    expect(summaries[0]?.texto).toContain('2 work copies')
    x.avanca(HOUR)
    await x.z.housekeep(x.w.id)
    expect(x.postadas.filter((p) => p.texto.startsWith('The organization week'))).toHaveLength(1)
  })
})
