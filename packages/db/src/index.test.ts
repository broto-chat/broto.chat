import { Database } from 'bun:sqlite'
import { describe, expect, setDefaultTimeout, test } from 'bun:test'
import { temporaryFolder } from '@broto/types/temporary'
import { Db, hashDoGatilho, novoId } from './index'
import { MIGRATIONS } from './migrations'

setDefaultTimeout(30_000)

const prepare = () => {
  const b = new Db()
  const p = b.createPerson('Ana@Ex.com', 'Ana', 'hash')
  const w = b.createWorkspace('Estúdio', p.id)
  return { b, p, w }
}

test('ids sort by time', async () => {
  const a = novoId()
  await Bun.sleep(2)
  expect(novoId() > a).toBe(true)
})

test('person, workspace and role', () => {
  const { b, p, w } = prepare()
  expect(b.personByEmail('ana@ex.com')?.id).toBe(p.id)
  expect(b.role(w.id, p.id)).toBe('owner')
  expect(b.workspacesOf(p.id)).toHaveLength(1)
  expect(b.workspace(w.id)?.ajustes.autonomia.modo).toBe('arriscado')
})

test('session expires', () => {
  const { b, p } = prepare()
  b.createSession('t1', p.id, 1000)
  b.createSession('t2', p.id, -1)
  expect(b.sessionPerson('t1')?.id).toBe(p.id)
  expect(b.sessionPerson('t2')).toBeNull()
})

describe('conversations', () => {
  test('unread counts only messages from others', () => {
    const { b, p, w } = prepare()
    const a = b.createAgent(w.id, {
      nome: 'Seiva',
      funcao: 'Atendimento',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
    })
    const c = b.createConversation(
      w.id,
      'direct',
      'Seiva',
      [
        { tipo: 'person', id: p.id },
        { tipo: 'agent', id: a.id },
      ],
      { agenteId: a.id },
    )
    b.createMessage({ conversaId: c.id, autorTipo: 'person', autorId: p.id, texto: 'oi' })
    b.createMessage({ conversaId: c.id, autorTipo: 'agent', autorId: a.id, texto: 'olá' })
    expect(b.conversationsOf(w.id, p.id)[0]?.naoLidas).toBe(1)
    b.readMark(c.id, p.id)
    expect(b.conversationsOf(w.id, p.id)[0]?.naoLidas).toBe(0)
    expect(b.directWithAgent(w.id, p.id, a.id)?.id).toBe(c.id)
  })

  test('threads stay out of the top level', () => {
    const { b, p, w } = prepare()
    const c = b.createConversation(w.id, 'channel', 'geral', [{ tipo: 'person', id: p.id }])
    const m = b.createMessage({ conversaId: c.id, autorTipo: 'person', autorId: p.id, texto: 'pergunta' })
    b.createMessage({
      conversaId: c.id,
      threadId: m.id,
      autorTipo: 'person',
      autorId: p.id,
      texto: 'resposta',
    })
    const top = b.messages(c.id)
    expect(top).toHaveLength(1)
    expect(top[0]?.respostas).toBe(1)
    expect(b.messages(c.id, { threadId: m.id })).toHaveLength(2)
  })
})

test('queue: an agent runs one execution at a time', () => {
  const { b, w } = prepare()
  const a = b.createAgent(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
  })
  const e1 = b.createRun({ workspaceId: w.id, agenteId: a.id, pedido: 'um' })
  b.createRun({ workspaceId: w.id, agenteId: a.id, pedido: 'dois' })
  expect(b.queueNext()?.id).toBe(e1.id)
  b.updateRun(e1.id, { estado: 'running' })
  expect(b.queueNext()).toBeNull()
  b.recoverRuns()
  expect(b.getRun(e1.id)?.estado).toBe('queued')
})

test('an approval is decided only once', () => {
  const { b, p, w } = prepare()
  const a = b.createAgent(w.id, {
    nome: 'Rui',
    funcao: '',
    cor: 'violet',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
  })
  const e = b.createRun({ workspaceId: w.id, agenteId: a.id, pedido: 'x' })
  const app = b.createApproval({
    workspaceId: w.id,
    execucaoId: e.id,
    agenteId: a.id,
    conversaId: null,
    ferramenta: 'rodar_comando',
    argumentos: { comando: 'ls' },
    chamadaId: 'c1',
    titulo: 'Rodar ls',
    resumo: '',
    risco: 'medium',
    motivo: 'Modo equilibrado do workspace (risco medio)',
    liberavel: true,
  })
  expect(b.decide(app.id, 'approved', p.id)?.estado).toBe('approved')
  expect(b.decide(app.id, 'declined', p.id)).toBeNull()
})

test('tasks are numbered per workspace', () => {
  const { b, w } = prepare()
  expect(b.createTask({ workspaceId: w.id, titulo: 'a' }).numero).toBe(1)
  expect(b.createTask({ workspaceId: w.id, titulo: 'b' }).numero).toBe(2)
})

test('agent keeps the Broto expression', () => {
  const db = new Db()
  const p = db.createPerson('e@x.y', 'Eva', 'x')
  const w = db.createWorkspace('Time', p.id)
  const base = { funcao: '', cor: 'ouro', instrucoes: '', provedor: 'demo', modelo: 'demo' } as const
  expect(db.createAgent(w.id, { nome: 'Teo', ...base }).expressao).toBe('neutre')
  const lu = db.createAgent(w.id, { nome: 'Lu', ...base, expressao: 'fier' })
  expect(lu.expressao).toBe('fier')
  expect(db.updateAgent(lu.id, { expressao: 'timide' })?.expressao).toBe('timide')
})

test('wiki: creates, searches, updates and sorts pinned first', () => {
  const db = new Db()
  const p = db.createPerson('w@x.y', 'Wil', 'x')
  const w = db.createWorkspace('Time', p.id)
  const a = db.createPage({
    workspaceId: w.id,
    slug: 'clientes',
    titulo: 'Clientes',
    corpo: 'Quem atende o Caio é a Seiva.',
    autorTipo: 'person',
    autorId: p.id,
  })
  const b = db.createPage({
    workspaceId: w.id,
    slug: 'estilo',
    titulo: 'Guia de estilo',
    corpo: 'Frases curtas.',
    autorTipo: 'person',
    autorId: p.id,
  })
  expect(db.pageSearch(w.id, 'caio').map((x) => x.id)).toEqual([a.id])
  expect(db.pageBySlug(w.id, 'estilo')?.id).toBe(b.id)
  db.updatePage(a.id, { fixada: true, editorTipo: 'agent', editorId: null })
  const list = db.pages(w.id)
  expect(list[0]?.id).toBe(a.id)
  expect(list[0]?.editorTipo).toBe('agent')
})

test('migration 25 renames the main Lia to Seiva and leaves the others', () => {
  const sql = new Database(':memory:', { strict: true })
  sql.exec('PRAGMA foreign_keys = ON')
  const index = MIGRATIONS.findIndex((m) => m.includes("'Seiva'"))
  for (let i = 0; i < index; i++) sql.exec(MIGRATIONS[i] as string)
  sql.exec(`
    INSERT INTO pessoas (id, email, nome, senha_hash, criado_em) VALUES ('p1', 'ana@ex.com', 'Ana', 'h', 1);
    INSERT INTO workspaces (id, nome, ajustes, criado_em) VALUES ('w1', 'Estúdio', '{"principalId":"a1"}', 1);
    INSERT INTO agentes (id, workspace_id, nome, provedor, modelo, estado_desde, criado_em) VALUES
      ('a1', 'w1', 'Lia', 'demo', 'demo', 1, 1), ('a2', 'w1', 'Lia 2', 'demo', 'demo', 1, 1);
  `)
  sql.exec(MIGRATIONS[index] as string)
  const name = (id: string) =>
    (sql.query('SELECT nome FROM agentes WHERE id = ?').get(id) as { nome: string }).nome
  expect(name('a1')).toBe('Seiva')
  expect(name('a2')).toBe('Lia 2')
})

describe('database file permission (#137)', () => {
  test('database on disk is owner-only (0600)', async () => {
    const { statSync, rmSync } = await import('node:fs')
    const { join } = await import('node:path')
    const dir = temporaryFolder('broto-perm-')
    try {
      const b = new Db(join(dir, 'broto.db'))
      expect(statSync(join(dir, 'broto.db')).mode & 0o777).toBe(0o600)
      b.sql.close()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('inbox (ADR 0086)', () => {
  test('a question with options leaves when someone chooses or a person answers later', async () => {
    const { b, p, w } = prepare()
    const c = b.createConversation(w.id, 'channel', 'tarefas', [{ tipo: 'person', id: p.id }])
    const options = { tipo: 'choices' as const, pergunta: 'Qual?', opcoes: ['A', 'B'] }
    const q1 = b.createMessage({
      conversaId: c.id,
      autorTipo: 'agent',
      autorId: 'a1',
      texto: 'q1',
      partes: [options],
    })
    await Bun.sleep(2)
    const t = b.createMessage({ conversaId: c.id, autorTipo: 'person', autorId: p.id, texto: 'raiz' })
    await Bun.sleep(2)
    const q2 = b.createMessage({
      conversaId: c.id,
      threadId: t.id,
      autorTipo: 'agent',
      autorId: 'a1',
      texto: 'q2',
      partes: [options],
    })
    // the person wrote at the top level after q1: it leaves; q2 is in a thread with no reply
    expect(b.messagesWithOpenChoice(w.id, 0).map((m) => m.id)).toEqual([q2.id])
    expect(q1.id).toBeTruthy()
  })

  test('replies in threads the person wrote in, without their own', async () => {
    const { b, p, w } = prepare()
    const c = b.createConversation(w.id, 'channel', 'geral', [{ tipo: 'person', id: p.id }])
    const root = b.createMessage({ conversaId: c.id, autorTipo: 'agent', autorId: 'a1', texto: 'raiz' })
    const other = b.createMessage({ conversaId: c.id, autorTipo: 'agent', autorId: 'a1', texto: 'outra' })
    b.createMessage({ conversaId: c.id, threadId: root.id, autorTipo: 'person', autorId: p.id, texto: 'eu' })
    const r = b.createMessage({
      conversaId: c.id,
      threadId: root.id,
      autorTipo: 'agent',
      autorId: 'a1',
      texto: 'r',
    })
    b.createMessage({ conversaId: c.id, threadId: other.id, autorTipo: 'agent', autorId: 'a1', texto: 'x' })
    expect(b.threadsResponsesOf(w.id, p.id, 0).map((m) => m.id)).toEqual([r.id])
  })
})

describe('priority queue', () => {
  test('what the person asked goes ahead of the task, which goes ahead of the routine', () => {
    const db = new Db()
    const p = db.createPerson('fila@b.c', 'Ana', 'x')
    const w = db.createWorkspace('Time', p.id)
    const agentEntry = (name: string) =>
      db.createAgent(w.id, {
        nome: name,
        funcao: '',
        cor: 'ouro',
        instrucoes: '',
        provedor: 'demo',
        modelo: 'demo',
        responsavelId: p.id,
      })
    const t = db.createTask({ workspaceId: w.id, titulo: 'x' })
    const r = db.createRoutine({
      workspaceId: w.id,
      agenteId: agentEntry('R0').id,
      nome: 'r',
      quando: '0 9 * * *',
      instrucao: 'x',
    })
    const routine = db.createRun({
      workspaceId: w.id,
      agenteId: agentEntry('R').id,
      rotinaId: r.id,
      pedido: 'r',
    })
    const task = db.createRun({
      workspaceId: w.id,
      agenteId: agentEntry('T').id,
      tarefaId: t.id,
      pedido: 't',
    })
    const pAgent = agentEntry('P')
    const c = db.createConversation(w.id, 'direct', 'P', [
      { tipo: 'person', id: p.id },
      { tipo: 'agent', id: pAgent.id },
    ])
    const person = db.createRun({ workspaceId: w.id, agenteId: pAgent.id, conversaId: c.id, pedido: 'p' })
    expect([1, 2, 3].map(() => db.getFromQueue('w', 60_000)?.id)).toEqual([person.id, task.id, routine.id])
  })
})

describe('webhook address secret (#1089)', () => {
  const routine = (db: Db, token: string) => {
    const p = db.createPerson('hook@b.c', 'Ana', 'x')
    const w = db.createWorkspace('Time', p.id)
    const a = db.createAgent(w.id, {
      nome: 'Seiva',
      funcao: '',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      responsavelId: p.id,
    })
    return db.createRoutine({
      workspaceId: w.id,
      agenteId: a.id,
      nome: 'Hook',
      quando: 'webhook',
      instrucao: 'x',
      gatilho: 'webhook',
      token,
    })
  }

  test('the database keeps only the hash and the secret comes back once', () => {
    const db = new Db()
    const r = routine(db, 'segredo-um')
    expect(r.token).toBe('segredo-um')
    expect(db.routine(r.id)?.token).toBeNull()
    expect(db.routineByToken('segredo-um')?.id).toBe(r.id)
    const line = db.sql.query('SELECT token, token_hash FROM routines WHERE id = ?').get(r.id) as {
      token: string | null
      token_hash: string
    }
    expect(line.token).toBeNull()
    expect(line.token_hash).toBe(hashDoGatilho('segredo-um'))
  })

  test('an old plain-text token becomes a hash on open and the URL keeps working', async () => {
    const { rmSync } = await import('node:fs')
    const { join } = await import('node:path')
    const dir = temporaryFolder('broto-hook-')
    try {
      const path = join(dir, 'broto.db')
      const a = new Db(path)
      const r = routine(a, 'temporario')
      a.sql.exec(`UPDATE routines SET token = 'url-antiga', token_hash = NULL WHERE id = '${r.id}'`)
      a.sql.close()
      const b = new Db(path)
      const line = b.sql.query('SELECT token FROM routines WHERE id = ?').get(r.id) as {
        token: string | null
      }
      expect(line.token).toBeNull()
      expect(b.routineByToken('url-antiga')?.id).toBe(r.id)
      expect(b.routineByToken('temporario')).toBeNull()
      b.sql.close()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('generating a new URL invalidates the old one', () => {
    const db = new Db()
    const r = routine(db, 'velho')
    const fresh = db.swapRoutineToken(r.id, 'novo', 'someone')
    expect(fresh?.token).toBe('novo')
    expect(db.routineByToken('velho')).toBeNull()
    expect(db.routineByToken('novo')?.id).toBe(r.id)
  })
})

test('connection uses: log, week summary and 90 days', () => {
  const { b, w } = prepare()
  const c = b.createConnection({
    workspaceId: w.id,
    app: 'mcp',
    nome: 'Issues',
    slug: 'issues',
    transporte: 'http',
    url: 'http://localhost:1/mcp',
    args: [],
    autenticacao: 'none',
  })
  const base = {
    workspaceId: w.id,
    conexaoId: c.id,
    ferramenta: 'buscar',
    titulo: 'Issues: Buscar',
    agenteId: 'a1',
    execucaoId: 'e1',
    conversaId: null,
    nivel: 'read' as const,
    duracaoMs: 120,
  }
  const now = Date.now()
  b.noteConnectionUsage({ ...base, ok: true, erro: null, em: now - 10 * 86_400_000 })
  b.noteConnectionUsage({ ...base, ok: true, erro: null, em: now - 1000 })
  b.noteConnectionUsage({ ...base, ok: false, erro: 'caiu', em: now })
  expect(b.connectionUsages(c.id).map((u) => [u.ok, u.erro])).toEqual([
    [false, 'caiu'],
    [true, null],
    [true, null],
  ])
  expect(b.usageSummary(w.id, now - 7 * 86_400_000)[c.id]).toEqual({ ultimo: now, usos: 2, falhas: 1 })
  // past 90 days: it goes away on the next entry
  b.noteConnectionUsage({ ...base, ok: true, erro: null, em: now + 91 * 86_400_000 })
  expect(b.connectionUsages(c.id)).toHaveLength(1)
  // the deleted connection takes its log with it
  b.deleteConnection(c.id)
  expect(b.connectionUsages(c.id)).toHaveLength(0)
})
