import { Database } from 'bun:sqlite'
import { describe, expect, test } from 'bun:test'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { Banco, hashDoGatilho, novoId } from './index'
import { MIGRACOES } from './migracoes'

const prepara = () => {
  const b = new Banco()
  const p = b.criaPessoa('Ana@Ex.com', 'Ana', 'hash')
  const w = b.criaWorkspace('Estúdio', p.id)
  return { b, p, w }
}

test('ids sort by time', async () => {
  const a = novoId()
  await Bun.sleep(2)
  expect(novoId() > a).toBe(true)
})

test('person, workspace and role', () => {
  const { b, p, w } = prepara()
  expect(b.pessoaPorEmail('ana@ex.com')?.id).toBe(p.id)
  expect(b.cargo(w.id, p.id)).toBe('dono')
  expect(b.workspacesDe(p.id)).toHaveLength(1)
  expect(b.workspace(w.id)?.ajustes.autonomia.modo).toBe('arriscado')
})

test('session expires', () => {
  const { b, p } = prepara()
  b.criaSessao('t1', p.id, 1000)
  b.criaSessao('t2', p.id, -1)
  expect(b.pessoaDaSessao('t1')?.id).toBe(p.id)
  expect(b.pessoaDaSessao('t2')).toBeNull()
})

describe('conversations', () => {
  test('unread counts only messages from others', () => {
    const { b, p, w } = prepara()
    const a = b.criaAgente(w.id, {
      nome: 'Seiva',
      funcao: 'Atendimento',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
    })
    const c = b.criaConversa(
      w.id,
      'direta',
      'Seiva',
      [
        { tipo: 'pessoa', id: p.id },
        { tipo: 'agente', id: a.id },
      ],
      { agenteId: a.id },
    )
    b.criaMensagem({ conversaId: c.id, autorTipo: 'pessoa', autorId: p.id, texto: 'oi' })
    b.criaMensagem({ conversaId: c.id, autorTipo: 'agente', autorId: a.id, texto: 'olá' })
    expect(b.conversasDe(w.id, p.id)[0]?.naoLidas).toBe(1)
    b.marcaLida(c.id, p.id)
    expect(b.conversasDe(w.id, p.id)[0]?.naoLidas).toBe(0)
    expect(b.diretaComAgente(w.id, p.id, a.id)?.id).toBe(c.id)
  })

  test('threads stay out of the top level', () => {
    const { b, p, w } = prepara()
    const c = b.criaConversa(w.id, 'canal', 'geral', [{ tipo: 'pessoa', id: p.id }])
    const m = b.criaMensagem({ conversaId: c.id, autorTipo: 'pessoa', autorId: p.id, texto: 'pergunta' })
    b.criaMensagem({
      conversaId: c.id,
      threadId: m.id,
      autorTipo: 'pessoa',
      autorId: p.id,
      texto: 'resposta',
    })
    const topo = b.mensagens(c.id)
    expect(topo).toHaveLength(1)
    expect(topo[0]?.respostas).toBe(1)
    expect(b.mensagens(c.id, { threadId: m.id })).toHaveLength(2)
  })
})

test('queue: an agent runs one execution at a time', () => {
  const { b, w } = prepara()
  const a = b.criaAgente(w.id, {
    nome: 'Teo',
    funcao: 'Dev',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
  })
  const e1 = b.criaExecucao({ workspaceId: w.id, agenteId: a.id, pedido: 'um' })
  b.criaExecucao({ workspaceId: w.id, agenteId: a.id, pedido: 'dois' })
  expect(b.proximaNaFila()?.id).toBe(e1.id)
  b.atualizaExecucao(e1.id, { estado: 'running' })
  expect(b.proximaNaFila()).toBeNull()
  b.recuperaExecucoes()
  expect(b.execucao(e1.id)?.estado).toBe('queued')
})

test('a run keeps the account error until it is cleared, and ignores a code it does not know', () => {
  const { b, w } = prepara()
  const a = b.criaAgente(w.id, {
    nome: 'Lia',
    funcao: '',
    cor: 'turquoise',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
  })
  const e = b.criaExecucao({ workspaceId: w.id, agenteId: a.id, pedido: 'x' })
  expect(b.execucao(e.id)?.erroConta).toBeUndefined()
  const erroConta = { codigo: 'limite_esgotado', conta: 'Claude Code', voltaEm: 123 } as const
  b.atualizaExecucao(e.id, { estado: 'failed', erroConta })
  b.atualizaExecucao(e.id, { titulo: 'outro' })
  expect(b.execucao(e.id)?.erroConta).toEqual(erroConta)
  b.atualizaExecucao(e.id, { erroConta: null })
  expect(b.execucao(e.id)?.erroConta).toBeUndefined()
  b.roda('UPDATE runs SET account_error = ? WHERE id = ?', '{"codigo":"outro","conta":"X"}', e.id)
  expect(b.execucao(e.id)?.erroConta).toBeUndefined()
})

test('an approval is decided only once', () => {
  const { b, p, w } = prepara()
  const a = b.criaAgente(w.id, {
    nome: 'Rui',
    funcao: '',
    cor: 'violet',
    instrucoes: '',
    provedor: 'demo',
    modelo: 'demo',
  })
  const e = b.criaExecucao({ workspaceId: w.id, agenteId: a.id, pedido: 'x' })
  const ap = b.criaAprovacao({
    workspaceId: w.id,
    execucaoId: e.id,
    agenteId: a.id,
    conversaId: null,
    ferramenta: 'rodar_comando',
    argumentos: { comando: 'ls' },
    chamadaId: 'c1',
    titulo: 'Rodar ls',
    resumo: '',
    risco: 'medio',
    motivo: 'Modo equilibrado do workspace (risco medio)',
    liberavel: true,
  })
  expect(b.decide(ap.id, 'approved', p.id)?.estado).toBe('approved')
  expect(b.decide(ap.id, 'declined', p.id)).toBeNull()
})

test('tasks are numbered per workspace', () => {
  const { b, w } = prepara()
  expect(b.criaTarefa({ workspaceId: w.id, titulo: 'a' }).numero).toBe(1)
  expect(b.criaTarefa({ workspaceId: w.id, titulo: 'b' }).numero).toBe(2)
})

test('agent keeps the Broto expression', () => {
  const db = new Banco()
  const p = db.criaPessoa('e@x.y', 'Eva', 'x')
  const w = db.criaWorkspace('Time', p.id)
  const base = { funcao: '', cor: 'ouro', instrucoes: '', provedor: 'demo', modelo: 'demo' } as const
  expect(db.criaAgente(w.id, { nome: 'Teo', ...base }).expressao).toBe('neutre')
  const lu = db.criaAgente(w.id, { nome: 'Lu', ...base, expressao: 'fier' })
  expect(lu.expressao).toBe('fier')
  expect(db.atualizaAgente(lu.id, { expressao: 'timide' })?.expressao).toBe('timide')
})

test('wiki: creates, searches, updates and sorts pinned first', () => {
  const db = new Banco()
  const p = db.criaPessoa('w@x.y', 'Wil', 'x')
  const w = db.criaWorkspace('Time', p.id)
  const a = db.criaPagina({
    workspaceId: w.id,
    slug: 'clientes',
    titulo: 'Clientes',
    corpo: 'Quem atende o Caio é a Seiva.',
    autorTipo: 'pessoa',
    autorId: p.id,
  })
  const b = db.criaPagina({
    workspaceId: w.id,
    slug: 'estilo',
    titulo: 'Guia de estilo',
    corpo: 'Frases curtas.',
    autorTipo: 'pessoa',
    autorId: p.id,
  })
  expect(db.buscaPaginas(w.id, 'caio').map((x) => x.id)).toEqual([a.id])
  expect(db.paginaPorSlug(w.id, 'estilo')?.id).toBe(b.id)
  db.atualizaPagina(a.id, { fixada: true, editorTipo: 'agente', editorId: null })
  const lista = db.paginas(w.id)
  expect(lista[0]?.id).toBe(a.id)
  expect(lista[0]?.editorTipo).toBe('agente')
})

test('migration 25 renames the main Lia to Seiva and leaves the others', () => {
  const sql = new Database(':memory:', { strict: true })
  sql.exec('PRAGMA foreign_keys = ON')
  const indice = MIGRACOES.findIndex((m) => m.includes("'Seiva'"))
  for (let i = 0; i < indice; i++) sql.exec(MIGRACOES[i] as string)
  sql.exec(`
    INSERT INTO pessoas (id, email, nome, senha_hash, criado_em) VALUES ('p1', 'ana@ex.com', 'Ana', 'h', 1);
    INSERT INTO workspaces (id, nome, ajustes, criado_em) VALUES ('w1', 'Estúdio', '{"principalId":"a1"}', 1);
    INSERT INTO agentes (id, workspace_id, nome, provedor, modelo, estado_desde, criado_em) VALUES
      ('a1', 'w1', 'Lia', 'demo', 'demo', 1, 1), ('a2', 'w1', 'Lia 2', 'demo', 'demo', 1, 1);
  `)
  sql.exec(MIGRACOES[indice] as string)
  const nome = (id: string) =>
    (sql.query('SELECT nome FROM agentes WHERE id = ?').get(id) as { nome: string }).nome
  expect(nome('a1')).toBe('Seiva')
  expect(nome('a2')).toBe('Lia 2')
})

describe('database file permission (#137)', () => {
  test('database on disk is owner-only (0600)', async () => {
    const { statSync, rmSync } = await import('node:fs')
    const { join } = await import('node:path')
    const dir = pastaTemporaria('broto-perm-')
    try {
      const b = new Banco(join(dir, 'broto.db'))
      expect(statSync(join(dir, 'broto.db')).mode & 0o777).toBe(0o600)
      b.sql.close()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

describe('inbox (ADR 0086)', () => {
  test('a question with options leaves when someone chooses or a person answers later', async () => {
    const { b, p, w } = prepara()
    const c = b.criaConversa(w.id, 'canal', 'tarefas', [{ tipo: 'pessoa', id: p.id }])
    const opcoes = { tipo: 'escolhas' as const, pergunta: 'Qual?', opcoes: ['A', 'B'] }
    const q1 = b.criaMensagem({
      conversaId: c.id,
      autorTipo: 'agente',
      autorId: 'a1',
      texto: 'q1',
      partes: [opcoes],
    })
    await Bun.sleep(2)
    const t = b.criaMensagem({ conversaId: c.id, autorTipo: 'pessoa', autorId: p.id, texto: 'raiz' })
    await Bun.sleep(2)
    const q2 = b.criaMensagem({
      conversaId: c.id,
      threadId: t.id,
      autorTipo: 'agente',
      autorId: 'a1',
      texto: 'q2',
      partes: [opcoes],
    })
    // the person wrote at the top level after q1: it leaves; q2 is in a thread with no reply
    expect(b.mensagensComEscolhaAberta(w.id, 0).map((m) => m.id)).toEqual([q2.id])
    expect(q1.id).toBeTruthy()
  })

  test('replies in threads the person wrote in, without their own', async () => {
    const { b, p, w } = prepara()
    const c = b.criaConversa(w.id, 'canal', 'geral', [{ tipo: 'pessoa', id: p.id }])
    const raiz = b.criaMensagem({ conversaId: c.id, autorTipo: 'agente', autorId: 'a1', texto: 'raiz' })
    const outra = b.criaMensagem({ conversaId: c.id, autorTipo: 'agente', autorId: 'a1', texto: 'outra' })
    b.criaMensagem({ conversaId: c.id, threadId: raiz.id, autorTipo: 'pessoa', autorId: p.id, texto: 'eu' })
    const r = b.criaMensagem({
      conversaId: c.id,
      threadId: raiz.id,
      autorTipo: 'agente',
      autorId: 'a1',
      texto: 'r',
    })
    b.criaMensagem({ conversaId: c.id, threadId: outra.id, autorTipo: 'agente', autorId: 'a1', texto: 'x' })
    expect(b.respostasNasThreadsDa(w.id, p.id, 0).map((m) => m.id)).toEqual([r.id])
  })
})

describe('priority queue', () => {
  test('what the person asked goes ahead of the task, which goes ahead of the routine', () => {
    const db = new Banco()
    const p = db.criaPessoa('fila@b.c', 'Ana', 'x')
    const w = db.criaWorkspace('Time', p.id)
    const ag = (nome: string) =>
      db.criaAgente(w.id, {
        nome,
        funcao: '',
        cor: 'ouro',
        instrucoes: '',
        provedor: 'demo',
        modelo: 'demo',
        responsavelId: p.id,
      })
    const t = db.criaTarefa({ workspaceId: w.id, titulo: 'x' })
    const r = db.criaRotina({
      workspaceId: w.id,
      agenteId: ag('R0').id,
      nome: 'r',
      quando: '0 9 * * *',
      instrucao: 'x',
    })
    const rotina = db.criaExecucao({ workspaceId: w.id, agenteId: ag('R').id, rotinaId: r.id, pedido: 'r' })
    const tarefa = db.criaExecucao({ workspaceId: w.id, agenteId: ag('T').id, tarefaId: t.id, pedido: 't' })
    const agP = ag('P')
    const c = db.criaConversa(w.id, 'direta', 'P', [
      { tipo: 'pessoa', id: p.id },
      { tipo: 'agente', id: agP.id },
    ])
    const pessoa = db.criaExecucao({ workspaceId: w.id, agenteId: agP.id, conversaId: c.id, pedido: 'p' })
    expect([1, 2, 3].map(() => db.pegaDaFila('w', 60_000)?.id)).toEqual([pessoa.id, tarefa.id, rotina.id])
  })
})

describe('webhook address secret (#1089)', () => {
  const rotina = (db: Banco, token: string) => {
    const p = db.criaPessoa('hook@b.c', 'Ana', 'x')
    const w = db.criaWorkspace('Time', p.id)
    const a = db.criaAgente(w.id, {
      nome: 'Seiva',
      funcao: '',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      responsavelId: p.id,
    })
    return db.criaRotina({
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
    const db = new Banco()
    const r = rotina(db, 'segredo-um')
    expect(r.token).toBe('segredo-um')
    expect(db.rotina(r.id)?.token).toBeNull()
    expect(db.rotinaPorToken('segredo-um')?.id).toBe(r.id)
    const linha = db.sql.query('SELECT token, token_hash FROM routines WHERE id = ?').get(r.id) as {
      token: string | null
      token_hash: string
    }
    expect(linha.token).toBeNull()
    expect(linha.token_hash).toBe(hashDoGatilho('segredo-um'))
  })

  test('an old plain-text token becomes a hash on open and the URL keeps working', async () => {
    const { rmSync } = await import('node:fs')
    const { join } = await import('node:path')
    const dir = pastaTemporaria('broto-hook-')
    try {
      const caminho = join(dir, 'broto.db')
      const a = new Banco(caminho)
      const r = rotina(a, 'temporario')
      a.sql.exec(`UPDATE routines SET token = 'url-antiga', token_hash = NULL WHERE id = '${r.id}'`)
      a.sql.close()
      const b = new Banco(caminho)
      const linha = b.sql.query('SELECT token FROM routines WHERE id = ?').get(r.id) as {
        token: string | null
      }
      expect(linha.token).toBeNull()
      expect(b.rotinaPorToken('url-antiga')?.id).toBe(r.id)
      expect(b.rotinaPorToken('temporario')).toBeNull()
      b.sql.close()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  test('generating a new URL invalidates the old one', () => {
    const db = new Banco()
    const r = rotina(db, 'velho')
    const nova = db.trocaTokenDaRotina(r.id, 'novo')
    expect(nova?.token).toBe('novo')
    expect(db.rotinaPorToken('velho')).toBeNull()
    expect(db.rotinaPorToken('novo')?.id).toBe(r.id)
  })
})

test('connection uses: log, week summary and 90 days', () => {
  const { b, w } = prepara()
  const c = b.criaConexao({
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
    nivel: 'ler' as const,
    duracaoMs: 120,
  }
  const agora = Date.now()
  b.anotaUsoDeConexao({ ...base, ok: true, erro: null, em: agora - 10 * 86_400_000 })
  b.anotaUsoDeConexao({ ...base, ok: true, erro: null, em: agora - 1000 })
  b.anotaUsoDeConexao({ ...base, ok: false, erro: 'caiu', em: agora })
  expect(b.usosDaConexao(c.id).map((u) => [u.ok, u.erro])).toEqual([
    [false, 'caiu'],
    [true, null],
    [true, null],
  ])
  expect(b.resumoDeUsos(w.id, agora - 7 * 86_400_000)[c.id]).toEqual({ ultimo: agora, usos: 2, falhas: 1 })
  // past 90 days: it goes away on the next entry
  b.anotaUsoDeConexao({ ...base, ok: true, erro: null, em: agora + 91 * 86_400_000 })
  expect(b.usosDaConexao(c.id)).toHaveLength(1)
  // the deleted connection takes its log with it
  b.apagaConexao(c.id)
  expect(b.usosDaConexao(c.id)).toHaveLength(0)
})
