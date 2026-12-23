import { describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Banco } from '@broto/db'
import { TabelaZeladoria } from '@broto/db/zeladoria'
import { type Agente, decisaoDaResposta, OPCOES_ZELADORIA, type Tarefa } from '@broto/tipos'
import { pastaTemporaria } from '@broto/tipos/temporaria'
import { disponiveis, FERRAMENTAS } from './ferramentas'
import { type Contexto, pastaDoAgente } from './ferramentas/comum'
import {
  COMANDO_APAGAR_PASTA,
  type CopiaNaPasta,
  comandoGuardarERemover,
  comandoRemover,
  destinoDaCopia,
  leArrumacao,
  leCopias,
  leEspaco,
  PARADA_APOS_MS,
  PRAZO_DO_AGENTE_MS,
  prefixoDaCopia,
  problemaDaTarefa,
  ROTEIRO_ARRUMA,
  ROTEIRO_COPIAS,
  ROTEIRO_ESPACO,
  ZELAR_A_CADA_MS,
} from './zeladoria'
import { aplicaDecisao, Zeladoria } from './zeladoriaMotor'
import { rodaNaPastaDoAgente } from './zeladoriaPasta'
import { candidatasASubstituta, leJulgamento, resumoDaSemana } from './zeladoriaSemana'

const HORA = 60 * 60_000
const DIA = 24 * HORA

const copia = (d: Partial<CopiaNaPasta> = {}): CopiaNaPasta => ({
  pasta: 'trabalhos/ab12cd34-feat-x',
  git: true,
  sujos: 0,
  semPush: 0,
  commitEm: 0,
  kb: 10,
  ramo: 'feat/x',
  ...d,
})

const tarefa = (d: Partial<Tarefa> = {}) => ({
  estado: 'doing' as Tarefa['estado'],
  arquivada: false,
  agenteId: 'a1',
  atualizadoEm: 0,
  progresso: [],
  plano: [],
  ...d,
})

describe('leCopias', () => {
  test('reads copies and loose folders, and leaves out what is not in trabalhos/', () => {
    const saida = [
      'COPIA\ttrabalhos/ab12cd34-feat-x\t2\t1\t1700000000\t512\tfeat/x',
      'SOLTA\ttrabalhos/velha\t40',
      'COPIA\t../fora\t0\t0\t0\t0\tx',
      'COPIA\ttrabalhos/a;rm -rf\t0\t0\t0\t0\tx',
      'lixo',
    ].join('\n')
    expect(leCopias(saida)).toEqual([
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
    const [c] = leCopias('COPIA\ttrabalhos/x\t\t\t\t\t')
    expect(c?.sujos).toBe(1)
    expect(c?.semPush).toBe(1)
  })

  test('the prefix is the start of the run id', () => {
    expect(prefixoDaCopia('trabalhos/ab12cd34-feat-x')).toBe('ab12cd34')
  })

  test('the script only reads and cleans worktree records', () => {
    expect(ROTEIRO_COPIAS).not.toMatch(/\brm\b|worktree remove|reset|checkout|clean/)
  })
})

describe('destinoDaCopia', () => {
  const agora = 30 * DIA
  const acabou = { estado: 'ready' as const, atualizadoEm: agora - 2 * DIA }

  test('trabalho rodando: fica', () => {
    expect(destinoDaCopia(copia(), { estado: 'running', atualizadoEm: 0 }, null, agora)).toBe('manter')
  })

  test('tarefa ainda aberta: fica, mesmo limpa', () => {
    expect(destinoDaCopia(copia(), acabou, { estado: 'review', arquivada: false }, agora)).toBe('manter')
  })

  test('acabou há pouco: espera', () => {
    expect(destinoDaCopia(copia(), { estado: 'ready', atualizadoEm: agora - HORA }, null, agora)).toBe(
      'manter',
    )
  })

  test('finished, clean and all on the remote: leaves on its own', () => {
    expect(destinoDaCopia(copia(), acabou, { estado: 'done', arquivada: false }, agora)).toBe('remover')
  })

  test('a complete task with loose work: saves in a commit and leaves, without asking', () => {
    expect(destinoDaCopia(copia({ sujos: 2 }), acabou, { estado: 'done', arquivada: false }, agora)).toBe(
      'guardar',
    )
    expect(destinoDaCopia(copia({ semPush: 1 }), acabou, { estado: 'todo', arquivada: true }, agora)).toBe(
      'guardar',
    )
  })

  test('finished with an uncommitted change or a commit without push: pending, never leaves on its own', () => {
    expect(destinoDaCopia(copia({ sujos: 3 }), acabou, null, agora)).toBe('pendente')
    expect(destinoDaCopia(copia({ semPush: 1 }), acabou, null, agora)).toBe('pendente')
  })

  test('with no known run, counts the time of the last commit', () => {
    expect(destinoDaCopia(copia({ commitEm: agora - DIA }), null, null, agora)).toBe('manter')
    expect(destinoDaCopia(copia({ commitEm: agora - 8 * DIA }), null, null, agora)).toBe('remover')
  })

  test('a loose folder (no .git) is pending', () => {
    expect(destinoDaCopia(copia({ git: false }), acabou, null, agora)).toBe('pendente')
  })
})

describe('problemaDaTarefa', () => {
  const agora = 30 * DIA

  test('done, archived or with work running: no problem', () => {
    expect(problemaDaTarefa(tarefa({ estado: 'done' }), [], agora)).toBeNull()
    expect(problemaDaTarefa(tarefa({ arquivada: true }), [], agora)).toBeNull()
    expect(problemaDaTarefa(tarefa(), [{ estado: 'waiting', atualizadoEm: 0, erro: null }], agora)).toBeNull()
  })

  test('in progress with no work running, past the deadline: stalled, with the why', () => {
    const p = problemaDaTarefa(
      tarefa({ plano: [{ id: '1', texto: 'x', feito: false, verificacao: '' }] }),
      [{ estado: 'failed', atualizadoEm: agora - PARADA_APOS_MS - HORA, erro: 'limite de uso' }],
      agora,
    )
    expect(p?.tipo).toBe('stalled_task')
    expect(p?.motivo).toContain('the last run failed (limite de uso)')
    expect(p?.motivo).toContain('1 open item')
  })

  test('before the deadline it is not stalled', () => {
    expect(problemaDaTarefa(tarefa({ atualizadoEm: agora - HORA }), [], agora)).toBeNull()
  })

  test('a forgotten review and an assigned task not started become a question for a person', () => {
    expect(
      problemaDaTarefa(tarefa({ estado: 'review', atualizadoEm: agora - 4 * DIA }), [], agora)?.tipo,
    ).toBe('forgotten_task')
    expect(
      problemaDaTarefa(tarefa({ estado: 'todo', atualizadoEm: agora - 15 * DIA }), [], agora)?.tipo,
    ).toBe('forgotten_task')
    expect(
      problemaDaTarefa(tarefa({ estado: 'todo', agenteId: null, atualizadoEm: 0 }), [], agora),
    ).toBeNull()
  })
})

test('the card answer becomes a decision only when it is one of the options', () => {
  expect(OPCOES_ZELADORIA.map((o) => decisaoDaResposta(o.texto))).toEqual([
    'continue',
    'discontinue',
    'later',
  ])
  expect(decisaoDaResposta('  continuar ')).toBe('continue')
  expect(decisaoDaResposta('acho que sim')).toBeNull()
})

function cena(op: { julga?: (sistema: string, texto: string) => Promise<string> } = {}) {
  const db = new Banco()
  const rita = db.criaPessoa('rita@a.com', 'Rita', 'x')
  const w = db.criaWorkspace('Time', rita.id)
  const novo = (nome: string, extra: Partial<Agente> = {}) =>
    db.criaAgente(w.id, {
      nome,
      funcao: '',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      responsavelId: rita.id,
      ...extra,
    })
  const seiva = novo('Seiva')
  db.atualizaWorkspace(w.id, { ajustes: { principalId: seiva.id } })
  const teo = novo('Teo', { acessos: { comandos: 'escrever' } })
  const eventos: Parameters<Banco['criaEvento']>[0][] = []
  const comandos: string[] = []
  let relogio = Date.now()
  let saidaRoteiro = ''
  const espacos = new Map<string, string>()
  const postadas: { conversaId: string; agenteId: string; texto: string }[] = []
  const z = new Zeladoria({
    db,
    recebe: (d) => eventos.push(d),
    direta: (_w, pessoaId, agente) => ({ id: `dm:${pessoaId}:${agente.id}` }),
    roda: async (a, comando) => {
      comandos.push(comando)
      if (comando === ROTEIRO_ESPACO) return { codigo: 0, saida: espacos.get(a.id) ?? '' }
      return { codigo: 0, saida: comando === ROTEIRO_COPIAS ? saidaRoteiro : '' }
    },
    posta: (conversaId, agente, texto) => postadas.push({ conversaId, agenteId: agente.id, texto }),
    ...(op.julga
      ? {
          julga: (_a: Agente, sistema: string, texto: string) =>
            op.julga?.(sistema, texto) ?? Promise.resolve(''),
        }
      : {}),
    agora: () => relogio,
  })
  return {
    db,
    tab: new TabelaZeladoria(db),
    w,
    rita,
    seiva,
    teo,
    z,
    eventos,
    comandos,
    postadas,
    espaco: (agenteId: string, kb: { trabalhos?: number; pasta: number; livre: number; total: number }) => {
      espacos.set(agenteId, `ESPACO\t${kb.trabalhos ?? 0}\t${kb.pasta}\t0\t${kb.livre}\t${kb.total}`)
    },
    avanca: (ms: number) => {
      relogio += ms
    },
    get agora() {
      return relogio
    },
    roteiro: (s: string) => {
      saidaRoteiro = s
    },
  }
}

describe('Zeladoria', () => {
  test("creates the janitor once, with the right hand's brain", async () => {
    const x = cena()
    await x.z.zela(x.w.id)
    await x.z.zela(x.w.id)
    const zeladores = x.db.agentes(x.w.id).filter((a) => a.funcao === 'Housekeeping')
    expect(zeladores.map((a) => a.nome)).toEqual(['Zeca'])
    expect(x.db.workspace(x.w.id)?.ajustes.zeladoria?.agenteId).toBe(zeladores[0]?.id)
    expect(zeladores[0]?.provedor).toBe(x.seiva.provedor)
  })

  test('a janitor archived by a person turns off the housekeeping', async () => {
    const x = cena()
    await x.z.zela(x.w.id)
    const id = x.db.workspace(x.w.id)?.ajustes.zeladoria?.agenteId as string
    x.db.atualizaAgente(id, { arquivado: true })
    expect(await x.z.zela(x.w.id)).toBeNull()
    expect(x.db.workspace(x.w.id)?.ajustes.zeladoria).toEqual({ ligada: false, agenteId: null })
    expect(x.db.agentes(x.w.id).some((a) => a.funcao === 'Housekeeping')).toBe(false)
  })

  test('stalled task: a note to the owner, after the deadline the question goes to the person', async () => {
    const x = cena()
    const t = x.db.criaTarefa({
      workspaceId: x.w.id,
      titulo: 'Arrumar o login',
      agenteId: x.teo.id,
      criadaPor: x.rita.id,
    })
    x.db.atualizaTarefa(t.id, { estado: 'doing' })
    x.avanca(PARADA_APOS_MS + HORA)
    const r1 = await x.z.zela(x.w.id)
    expect(r1?.cutucados).toBe(1)
    expect(x.eventos.at(-1)).toMatchObject({ agenteId: x.teo.id, tipo: 'task', tarefaId: t.id })
    expect(x.eventos.at(-1)?.texto).toContain('task #1 (Arrumar o login)')

    // outra passada antes do prazo não insiste
    await x.z.zela(x.w.id)
    expect(x.eventos).toHaveLength(1)

    x.avanca(PRAZO_DO_AGENTE_MS + HORA)
    const r2 = await x.z.zela(x.w.id)
    expect(r2?.perguntados).toBe(1)
    const zeca = x.db.workspace(x.w.id)?.ajustes.zeladoria?.agenteId
    const pedido = x.eventos.at(-1)
    expect(pedido).toMatchObject({ agenteId: zeca, tipo: 'routine', pessoaId: x.rita.id })
    expect(pedido?.conversaId).toBe(`dm:${x.rita.id}:${zeca}`)
    const achado = x.tab.porChave(x.w.id, `tarefa:${t.id}`)
    expect(achado?.estado).toBe('asked')
    expect(pedido?.texto).toContain(achado?.pergunta as string)

    // perguntado: espera a pessoa, não pergunta de novo
    x.avanca(ZELAR_A_CADA_MS)
    await x.z.zela(x.w.id)
    expect(x.eventos).toHaveLength(2)
  })

  test('stalled tasks wake gradually: two per round, one per agent', async () => {
    const x = cena()
    const bia = x.db.criaAgente(x.w.id, {
      nome: 'Bia',
      funcao: '',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      responsavelId: x.rita.id,
    })
    for (const [titulo, agenteId] of [
      ['A', x.teo.id],
      ['B', x.teo.id],
      ['C', bia.id],
      ['D', bia.id],
    ] as const) {
      const t = x.db.criaTarefa({ workspaceId: x.w.id, titulo, agenteId, criadaPor: x.rita.id })
      x.db.atualizaTarefa(t.id, { estado: 'doing' })
    }
    x.avanca(PARADA_APOS_MS + HORA)
    const r1 = await x.z.zela(x.w.id)
    expect(r1?.cutucados).toBe(2)
    expect(new Set(x.eventos.map((e) => e.agenteId))).toEqual(new Set([x.teo.id, bia.id]))
    expect(r1?.perguntados).toBe(0)

    x.avanca(ZELAR_A_CADA_MS)
    const r2 = await x.z.zela(x.w.id)
    expect(r2?.cutucados).toBe(2)
    expect(new Set(x.eventos.map((e) => e.tarefaId)).size).toBe(4)

    x.avanca(ZELAR_A_CADA_MS)
    expect((await x.z.zela(x.w.id))?.cutucados).toBe(0)
  })

  test('the run from the nudge itself does not reset the deadline: a note, then the question', async () => {
    const x = cena()
    const t = x.db.criaTarefa({ workspaceId: x.w.id, titulo: 'X', agenteId: x.teo.id, criadaPor: x.rita.id })
    x.db.atualizaTarefa(t.id, { estado: 'doing' })
    x.avanca(PARADA_APOS_MS + HORA)
    expect((await x.z.zela(x.w.id))?.cutucados).toBe(1)

    const e = x.db.criaExecucao({ workspaceId: x.w.id, agenteId: x.teo.id, pedido: 'recado', tarefaId: t.id })
    x.avanca(ZELAR_A_CADA_MS)
    expect((await x.z.zela(x.w.id))?.resolvidos).toBe(0)
    x.db.atualizaExecucao(e.id, { estado: 'ready' })
    x.db.atualizaTarefa(t.id, { estado: 'doing' })

    x.avanca(PARADA_APOS_MS + HORA)
    expect((await x.z.zela(x.w.id))?.cutucados).toBe(0)
    expect(x.eventos).toHaveLength(1)

    x.avanca(PRAZO_DO_AGENTE_MS)
    expect((await x.z.zela(x.w.id))?.perguntados).toBe(1)
  })

  test('a task that moved again resolves the finding', async () => {
    const x = cena()
    const t = x.db.criaTarefa({ workspaceId: x.w.id, titulo: 'X', agenteId: x.teo.id })
    x.db.atualizaTarefa(t.id, { estado: 'doing' })
    x.avanca(PARADA_APOS_MS + HORA)
    await x.z.zela(x.w.id)
    x.db.atualizaTarefa(t.id, { estado: 'done' })
    const r = await x.z.zela(x.w.id)
    expect(r?.resolvidos).toBe(1)
    expect(x.tab.porChave(x.w.id, `tarefa:${t.id}`)?.estado).toBe('resolved')
  })

  test('a clean copy pushed with finished work leaves on its own; with unsaved work, it becomes a note', async () => {
    const x = cena()
    const e1 = x.db.criaExecucao({ workspaceId: x.w.id, agenteId: x.teo.id, pedido: 'a' })
    const e2 = x.db.criaExecucao({ workspaceId: x.w.id, agenteId: x.teo.id, pedido: 'b' })
    x.db.atualizaExecucao(e1.id, { estado: 'ready' })
    x.db.atualizaExecucao(e2.id, { estado: 'ready' })
    const limpa = `trabalhos/${e1.id.slice(0, 8)}-feat-a`
    const suja = `trabalhos/${e2.id.slice(0, 8)}-feat-b`
    x.roteiro([`COPIA\t${limpa}\t0\t0\t0\t100\tfeat/a`, `COPIA\t${suja}\t2\t0\t0\t100\tfeat/b`].join('\n'))
    x.avanca(2 * DIA)
    const r = await x.z.zela(x.w.id)
    expect(r?.removidas).toEqual([limpa])
    expect(
      x.comandos.some(
        (c) => c.includes(`'${limpa}'`) && c.includes('worktree remove') && !c.includes('--force'),
      ),
    ).toBe(true)
    expect(x.comandos.some((c) => c.includes(suja) && c.includes('worktree remove'))).toBe(false)
    expect(x.eventos.at(-1)).toMatchObject({ agenteId: x.teo.id, tipo: 'routine' })
    expect(x.eventos.at(-1)?.texto).toContain(suja)
    expect(x.tab.porChave(x.w.id, `copia:${x.teo.id}:${suja}`)?.estado).toBe('nudged')
  })

  test('an agent without a terminal has no copies to check', async () => {
    const x = cena()
    x.db.atualizaAgente(x.teo.id, { acessos: { comandos: 'nenhum' } })
    await x.z.zela(x.w.id)
    expect(x.comandos.filter((c) => c === ROTEIRO_COPIAS)).toEqual([])
  })

  test('discontinuing a copy saves it in a commit and removes the folder on the next pass', async () => {
    const x = cena()
    const e = x.db.criaExecucao({ workspaceId: x.w.id, agenteId: x.teo.id, pedido: 'a' })
    x.db.atualizaExecucao(e.id, { estado: 'failed' })
    const pasta = `trabalhos/${e.id.slice(0, 8)}-feat-c`
    x.roteiro(`COPIA\t${pasta}\t1\t0\t0\t100\tfeat/c`)
    x.avanca(2 * DIA)
    await x.z.zela(x.w.id)
    const a = x.tab.porChave(x.w.id, `copia:${x.teo.id}:${pasta}`)
    if (!a) throw new Error('sem achado')
    x.tab.muda(a.id, { estado: 'asked', pergunta: 'p' })
    const zeca = x.db.workspace(x.w.id)?.ajustes.zeladoria?.agenteId as string
    aplicaDecisao({ db: x.db, recebe: () => {} }, x.tab.achado(a.id) as never, 'discontinue', {
      pessoaId: x.rita.id,
      agenteId: zeca,
    })
    const r = await x.z.zela(x.w.id)
    expect(r?.guardadas).toEqual([pasta])
    expect(x.comandos.some((c) => c.includes("commit -q --no-verify -m 'wip: saved by housekeeping'"))).toBe(
      true,
    )
    expect(x.tab.achado(a.id)?.estado).toBe('resolved')
  })
})

describe('aplicaDecisao', () => {
  const prepara = () => {
    const x = cena()
    const t = x.db.criaTarefa({
      workspaceId: x.w.id,
      titulo: 'Relatório',
      agenteId: x.teo.id,
      criadaPor: x.rita.id,
    })
    const a = x.tab.abre({
      workspaceId: x.w.id,
      tipo: 'stalled_task',
      chave: `tarefa:${t.id}`,
      tarefaId: t.id,
      agenteId: x.teo.id,
      pasta: null,
      motivo: 'parou',
    })
    const eventos: unknown[] = []
    const aplica = (d: 'continue' | 'discontinue' | 'later') =>
      aplicaDecisao({ db: x.db, recebe: (e) => eventos.push(e), agora: x.agora }, a, d, {
        pessoaId: x.rita.id,
        agenteId: x.seiva.id,
      })
    return { x, t, a, eventos, aplica }
  }

  test('discontinuing archives the task with a comment from whoever decided', () => {
    const { x, t, a, aplica } = prepara()
    expect(aplica('discontinue')).toContain('discontinued')
    const depois = x.db.tarefa(t.id)
    expect(depois?.arquivada).toBe(true)
    expect(depois?.comentarios.at(-1)?.texto).toContain('decision of Rita')
    expect(x.tab.achado(a.id)).toMatchObject({ estado: 'resolved', decisao: 'discontinue' })
  })

  test('continuing returns it to the agent and gives slack before looking again', () => {
    const { x, a, eventos, aplica } = prepara()
    aplica('continue')
    expect(eventos).toHaveLength(1)
    expect(eventos[0]).toMatchObject({ agenteId: x.teo.id, tipo: 'task' })
    const depois = x.tab.achado(a.id)
    expect(depois?.estado).toBe('nudged')
    expect((depois?.ate ?? 0) - x.agora).toBeGreaterThan(2 * DIA)
  })

  test('depois fica quieto por duas semanas', () => {
    const { x, a, eventos, aplica } = prepara()
    aplica('later')
    expect(eventos).toHaveLength(0)
    expect(x.tab.achado(a.id)?.estado).toBe('snoozed')
    expect((x.tab.achado(a.id)?.ate ?? 0) - x.agora).toBe(14 * DIA)
  })
})

describe('decidir_zeladoria', () => {
  const ferramenta = FERRAMENTAS.find((f) => f.nome === 'decidir_zeladoria')
  const prepara = async () => {
    const x = cena()
    await x.z.zela(x.w.id)
    const zeca = x.db.agente(x.db.workspace(x.w.id)?.ajustes.zeladoria?.agenteId as string) as Agente
    const t = x.db.criaTarefa({ workspaceId: x.w.id, titulo: 'Relatório', agenteId: x.teo.id })
    const a = x.tab.abre({
      workspaceId: x.w.id,
      tipo: 'forgotten_task',
      chave: `tarefa:${t.id}`,
      tarefaId: t.id,
      agenteId: x.teo.id,
      pasta: null,
      motivo: 'esquecida',
    })
    x.tab.muda(a.id, { estado: 'asked', pergunta: 'A tarefa #1 parou. O que faço com ela?' })
    const execucao = x.db.criaExecucao({ workspaceId: x.w.id, agenteId: zeca.id, pedido: 'zeladoria' })
    const pasta = pastaTemporaria('broto-zeladoria-')
    const ctx = (agente: Agente) =>
      ({
        db: x.db,
        agente,
        execucao,
        pasta,
        avisa: () => {},
        partes: [],
        enfileira: () => {},
        recebe: () => {},
      }) as unknown as Contexto
    const cartao = (pergunta: string, opcoes: string[], resposta: string) => {
      const ap = x.db.criaAprovacao({
        workspaceId: x.w.id,
        execucaoId: execucao.id,
        agenteId: zeca.id,
        conversaId: null,
        ferramenta: 'perguntar',
        argumentos: { pergunta, opcoes, outra: false },
        chamadaId: `c${Math.random()}`,
        titulo: pergunta,
        resumo: '',
        risco: 'baixo',
        motivo: '',
        liberavel: false,
      })
      x.db.respondeAprovacao(ap.id, resposta)
      x.db.decide(ap.id, 'approved', x.rita.id)
    }
    const limpa = () => rmSync(pasta, { recursive: true, force: true })
    return { x, zeca, t, a, ctx, cartao, limpa }
  }

  test('only the janitor receives and uses the tool', async () => {
    const { x, a, ctx, limpa } = await prepara()
    expect(disponiveis(x.teo.acessos).some((f) => f.nome === 'decidir_zeladoria')).toBe(false)
    expect(disponiveis(x.seiva.acessos).some((f) => f.nome === 'decidir_zeladoria')).toBe(false)
    const zeca = x.db.agente(x.db.workspace(x.w.id)?.ajustes.zeladoria?.agenteId as string) as Agente
    expect(disponiveis(zeca.acessos).some((f) => f.nome === 'decidir_zeladoria')).toBe(true)
    await expect(ferramenta?.executa(ctx(x.teo), { achado: a.id }) as Promise<unknown>).rejects.toThrow(
      'only the team housekeeper',
    )
    limpa()
  })

  test('without an answer on the right card, nothing changes', async () => {
    const { x, zeca, a, ctx, cartao, limpa } = await prepara()
    // pergunta com outro texto: não vale para este achado
    cartao(
      'Outra coisa?',
      OPCOES_ZELADORIA.map((o) => o.texto),
      'Descontinuar',
    )
    await expect(ferramenta?.executa(ctx(zeca), { achado: a.id }) as Promise<unknown>).rejects.toThrow(
      'no answer yet',
    )
    expect(x.tab.achado(a.id)?.estado).toBe('asked')
    limpa()
  })

  test('options swapped by the model do not count', async () => {
    const { zeca, a, ctx, cartao, limpa } = await prepara()
    cartao('A tarefa #1 parou. O que faço com ela?', ['Sim', 'Não'], 'Sim')
    await expect(ferramenta?.executa(ctx(zeca), { achado: a.id }) as Promise<unknown>).rejects.toThrow(
      'no answer yet',
    )
    limpa()
  })

  test('applies the answer the person tapped', async () => {
    const { x, zeca, t, a, ctx, cartao, limpa } = await prepara()
    cartao(
      'A tarefa #1 parou. O que faço com ela?',
      OPCOES_ZELADORIA.map((o) => o.texto),
      'Descontinuar',
    )
    const r = await ferramenta?.executa(ctx(zeca), { achado: a.id })
    expect(String(r)).toContain('discontinued')
    expect(x.db.tarefa(t.id)?.arquivada).toBe(true)
    // de novo: já decidido, nada muda
    expect(String(await ferramenta?.executa(ctx(zeca), { achado: a.id }))).toContain(
      'not waiting for a decision',
    )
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
    const dataDir = pastaTemporaria('broto-zeladoria-git-')
    try {
      const db = new Banco()
      const rita = db.criaPessoa('r@a.com', 'Rita', 'x')
      const w = db.criaWorkspace('T', rita.id)
      const teo = db.criaAgente(w.id, {
        nome: 'Teo',
        funcao: '',
        cor: 'ouro',
        instrucoes: '',
        provedor: 'demo',
        modelo: 'demo',
      })
      const pasta = pastaDoAgente(dataDir, teo.id)
      const remoto = join(dataDir, 'remoto.git')
      mkdirSync(remoto, { recursive: true })
      git(remoto, 'init', '-q', '--bare', '-b', 'main')
      const espelho = join(pasta, 'compartilhada', 'repos', 'app')
      mkdirSync(espelho, { recursive: true })
      git(espelho, 'init', '-q', '-b', 'main')
      writeFileSync(join(espelho, 'a.txt'), 'a')
      git(espelho, 'add', '.')
      git(espelho, 'commit', '-q', '-m', 'um')
      git(espelho, 'remote', 'add', 'origin', remoto)
      git(espelho, 'push', '-q', 'origin', 'main')
      git(
        espelho,
        'worktree',
        'add',
        '-q',
        '-b',
        'feat/limpa',
        join(pasta, 'trabalhos', 'aaaa1111-feat-limpa'),
        'main',
      )
      git(
        espelho,
        'worktree',
        'add',
        '-q',
        '-b',
        'feat/suja',
        join(pasta, 'trabalhos', 'bbbb2222-feat-suja'),
        'main',
      )
      writeFileSync(join(pasta, 'trabalhos', 'bbbb2222-feat-suja', 'b.txt'), 'b')

      const roda = rodaNaPastaDoAgente({ db, dataDir })
      const lista = await roda(teo, ROTEIRO_COPIAS)
      const copias = leCopias(lista?.saida ?? '')
      expect(copias.map((c) => [c.pasta, c.sujos, c.semPush])).toEqual([
        ['trabalhos/aaaa1111-feat-limpa', 0, 0],
        ['trabalhos/bbbb2222-feat-suja', 1, 0],
      ])

      expect((await roda(teo, comandoRemover('trabalhos/bbbb2222-feat-suja')))?.codigo).not.toBe(0)
      expect(existsSync(join(pasta, 'trabalhos', 'bbbb2222-feat-suja', 'b.txt'))).toBe(true)

      expect((await roda(teo, comandoRemover('trabalhos/aaaa1111-feat-limpa')))?.codigo).toBe(0)
      expect(existsSync(join(pasta, 'trabalhos', 'aaaa1111-feat-limpa'))).toBe(false)

      expect((await roda(teo, comandoGuardarERemover('trabalhos/bbbb2222-feat-suja')))?.codigo).toBe(0)
      expect(existsSync(join(pasta, 'trabalhos', 'bbbb2222-feat-suja'))).toBe(false)
      expect(git(espelho, 'show', 'feat/suja:b.txt')).toBe('b')
      expect(git(espelho, 'log', '-1', '--format=%s', 'feat/suja')).toBe('wip: saved by housekeeping')

      const morto = join(pasta, 'compartilhada', 'repos', 'morto')
      mkdirSync(morto, { recursive: true })
      git(morto, 'init', '-q', '-b', 'main')
      writeFileSync(join(morto, 'm.txt'), 'm')
      git(morto, 'add', '.')
      git(morto, 'commit', '-q', '-m', 'm')
      git(morto, 'remote', 'add', 'origin', remoto)
      git(morto, 'push', '-q', 'origin', 'main:morto')
      git(morto, 'branch', '-q', '-u', 'origin/morto')
      git(morto, 'update-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/morto')
      for (const f of ['HEAD', 'index', 'FETCH_HEAD']) {
        const alvo = join(morto, '.git', f)
        if (!existsSync(alvo)) writeFileSync(alvo, '')
        Bun.spawnSync(['touch', '-t', '202001010000', alvo])
      }

      const arrumou = leArrumacao((await roda(teo, ROTEIRO_ARRUMA))?.saida ?? '')
      expect(arrumou.ramos).toEqual(['app:feat/limpa'])
      expect(arrumou.clones.map((c) => c.pasta)).toEqual(['compartilhada/repos/morto'])
      expect(existsSync(morto)).toBe(false)
      expect(existsSync(espelho)).toBe(true)
      expect(git(espelho, 'branch', '--list', 'feat/suja')).toContain('feat/suja')
    } finally {
      rmSync(dataDir, { recursive: true, force: true })
    }
  }, 30_000)
})

test('whoever created the task and left the team does not get the question: it goes to whoever looks after the janitor', async () => {
  const x = cena()
  x.db.adicionaMembro(x.w.id, x.rita.id, 'dono')
  const ex = x.db.criaPessoa('ex@a.com', 'Ex', 'x')
  const t = x.db.criaTarefa({ workspaceId: x.w.id, titulo: 'Velha', agenteId: x.teo.id, criadaPor: ex.id })
  x.db.atualizaTarefa(t.id, { estado: 'review' })
  x.avanca(4 * DIA)
  await x.z.zela(x.w.id)
  expect(x.eventos.at(-1)?.pessoaId).toBe(x.rita.id)
})

describe('storage, brain and archived folders', () => {
  const GB = 1024 * 1024

  test('reads the space script measurement', () => {
    expect(leEspaco('ESPACO\t10\t200\t30\t4000\t9000')).toEqual({
      trabalhosKb: 10,
      pastaKb: 200,
      compartilhadaKb: 30,
      livreKb: 4000,
      totalKb: 9000,
    })
    expect(leEspaco('nada')).toBeNull()
  })

  test('the space script only measures', () => {
    expect(ROTEIRO_ESPACO).not.toMatch(/\brm\b|worktree|-delete/)
  })

  test('measures each folder at most every 6 hours', async () => {
    const x = cena()
    x.espaco(x.teo.id, { pasta: 100, livre: 100 * GB, total: 200 * GB })
    await x.z.zela(x.w.id)
    expect(x.tab.medicao(x.teo.id)?.pastaKb).toBe(100)
    const antes = x.comandos.filter((c) => c === ROTEIRO_ESPACO).length
    x.avanca(HORA)
    await x.z.zela(x.w.id)
    const depois = x.comandos.filter((c) => c === ROTEIRO_ESPACO).length
    expect(depois - antes).toBe(2)
  })

  test('tight disk becomes one notice a day for whoever looks after it, with what takes the most', async () => {
    const x = cena()
    x.espaco(x.teo.id, { trabalhos: 3 * GB, pasta: 8 * GB, livre: 2 * GB, total: 100 * GB })
    const r = await x.z.zela(x.w.id)
    expect(r?.avisos).toBe(1)
    expect(x.postadas[0]?.texto).toContain('The disk of this server has 2,0 GB free (2%)')
    expect(x.postadas[0]?.texto).toContain('Teo, 8,0 GB (3,0 GB in work copies)')
    expect(x.postadas[0]?.conversaId).toContain(`dm:${x.rita.id}:`)
    x.avanca(HORA)
    await x.z.zela(x.w.id)
    expect(x.postadas).toHaveLength(1)
    x.espaco(x.teo.id, { pasta: GB, livre: 60 * GB, total: 100 * GB })
    x.avanca(7 * HORA)
    await x.z.zela(x.w.id)
    expect(x.tab.porChave(x.w.id, 'disco:servidor')?.estado).toBe('resolved')
  })

  test('a brain with an empty note gets one notice a week', async () => {
    const x = cena()
    x.db.criaPagina({
      workspaceId: x.w.id,
      slug: 'vazia',
      titulo: 'Vazia',
      corpo: '',
      autorTipo: 'pessoa',
      autorId: x.rita.id,
    })
    await x.z.zela(x.w.id)
    expect(x.postadas.at(-1)?.texto).toContain('1 empty note(s)')
    x.avanca(2 * DIA)
    await x.z.zela(x.w.id)
    expect(x.postadas.filter((p) => p.texto.includes('team brain'))).toHaveLength(1)
  })

  test('an agent folder archived a month ago: the janitor asks, and discontinuing deletes', async () => {
    const x = cena()
    const velho = x.db.criaAgente(x.w.id, {
      nome: 'Rui',
      funcao: '',
      cor: 'ouro',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      responsavelId: x.rita.id,
    })
    x.db.atualizaAgente(velho.id, { arquivado: true, estado: 'dormindo' })
    x.espaco(velho.id, { pasta: 2 * GB, livre: 100 * GB, total: 200 * GB })
    await x.z.zela(x.w.id)
    expect(x.tab.porChave(x.w.id, `pasta:${velho.id}`)).toBeNull()

    x.avanca(31 * DIA)
    await x.z.zela(x.w.id)
    const a = x.tab.porChave(x.w.id, `pasta:${velho.id}`)
    expect(a?.estado).toBe('asked')
    expect(a?.pergunta).toContain('Rui was archived 31 days ago and the folder still takes 2,0 GB')
    expect(x.comandos.includes(COMANDO_APAGAR_PASTA)).toBe(false)

    const zeca = x.db.workspace(x.w.id)?.ajustes.zeladoria?.agenteId as string
    aplicaDecisao({ db: x.db, recebe: () => {} }, a as never, 'discontinue', {
      pessoaId: x.rita.id,
      agenteId: zeca,
    })
    const r = await x.z.zela(x.w.id)
    expect(r?.apagadas).toEqual(['Rui'])
    expect(x.comandos.includes(COMANDO_APAGAR_PASTA)).toBe(true)
    expect(x.tab.medicao(velho.id)).toBeNull()
  })

  test('continuing on an archived folder keeps it for 90 days', () => {
    const x = cena()
    const a = x.tab.abre({
      workspaceId: x.w.id,
      tipo: 'archived_folder',
      chave: 'pasta:x',
      tarefaId: null,
      agenteId: x.teo.id,
      pasta: null,
      motivo: 'm',
    })
    aplicaDecisao({ db: x.db, recebe: () => {}, agora: x.agora }, a, 'continue', {
      pessoaId: x.rita.id,
      agenteId: x.seiva.id,
    })
    expect(x.tab.achado(a.id)).toMatchObject({ estado: 'snoozed', decisao: 'continue' })
    expect((x.tab.achado(a.id)?.ate ?? 0) - x.agora).toBe(90 * DIA)
  })
})

describe('judgment and weekly summary', () => {
  test('reads the judgment only with a number that was among the candidates', () => {
    expect(leJulgamento('{"substituidaPor": 14, "porque": "faz o mesmo login."}', [14, 15])).toEqual({
      substituidaPor: 14,
      porque: 'faz o mesmo login.',
    })
    expect(leJulgamento('{"substituidaPor": 99, "porque": "x"}', [14])).toBeNull()
    expect(leJulgamento('{"substituidaPor": null, "porque": ""}', [14])).toBeNull()
    expect(leJulgamento('não sei', [14])).toBeNull()
  })

  test('candidates: other tasks created later and touched in the last month', () => {
    const agora = 100 * DIA
    const base = { titulo: 't', descricao: '', estado: 'todo' as const, arquivada: false }
    const c = candidatasASubstituta(
      { id: 'p', criadoEm: 50 * DIA },
      [
        { id: 'p', numero: 1, criadoEm: 50 * DIA, atualizadoEm: agora, ...base },
        { id: 'a', numero: 2, criadoEm: 60 * DIA, atualizadoEm: agora - DIA, ...base },
        { id: 'b', numero: 3, criadoEm: 10 * DIA, atualizadoEm: agora, ...base },
        { id: 'c', numero: 4, criadoEm: 60 * DIA, atualizadoEm: agora - 40 * DIA, ...base },
      ],
      agora,
    )
    expect(c.map((t) => t.numero)).toEqual([2])
  })

  test('stalled task replaced: the question says which one took its place', async () => {
    const pedidos: string[] = []
    const x = cena({
      julga: async (_s, texto) => {
        pedidos.push(texto)
        return '{"substituidaPor": 2, "porque": "o login novo cobre o mesmo pedido"}'
      },
    })
    x.db.atualizaAgente(x.seiva.id, { provedor: 'anthropic', modelo: 'claude-sonnet-5-5' })
    const velha = x.db.criaTarefa({
      workspaceId: x.w.id,
      titulo: 'Login antigo',
      agenteId: x.teo.id,
      criadaPor: x.rita.id,
    })
    x.db.atualizaTarefa(velha.id, { estado: 'review' })
    x.db.criaTarefa({ workspaceId: x.w.id, titulo: 'Login novo', agenteId: x.teo.id })
    x.avanca(4 * DIA)
    await x.z.zela(x.w.id)
    expect(pedidos[0]).toContain('Stalled task: #1')
    expect(pedidos[0]).toContain('#2 [todo] Login novo')
    const a = x.tab.porChave(x.w.id, `tarefa:${velha.id}`)
    expect(a?.pergunta).toContain(
      'It looks like #2 (Login novo) took its place: o login novo cobre o mesmo pedido.',
    )
    expect(x.eventos.at(-1)?.texto).toContain(a?.pergunta as string)
  })

  test('without a reliable judgment, asks the simple way', async () => {
    const x = cena({ julga: async () => 'talvez' })
    x.db.atualizaAgente(x.seiva.id, { provedor: 'anthropic', modelo: 'claude-sonnet-5-5' })
    const t = x.db.criaTarefa({ workspaceId: x.w.id, titulo: 'X', agenteId: x.teo.id, criadaPor: x.rita.id })
    x.db.atualizaTarefa(t.id, { estado: 'review' })
    x.db.criaTarefa({ workspaceId: x.w.id, titulo: 'Y', agenteId: x.teo.id })
    x.avanca(4 * DIA)
    await x.z.zela(x.w.id)
    expect(x.tab.porChave(x.w.id, `tarefa:${t.id}`)?.pergunta).toMatch(
      /nobody looked\. What should I do with it\?$/,
    )
  })

  test('tarefa apagada resolve o achado dela', async () => {
    const x = cena()
    const t = x.db.criaTarefa({ workspaceId: x.w.id, titulo: 'X', agenteId: x.teo.id })
    x.db.atualizaTarefa(t.id, { estado: 'doing' })
    x.avanca(PARADA_APOS_MS + HORA)
    await x.z.zela(x.w.id)
    expect(x.tab.porChave(x.w.id, `tarefa:${t.id}`)?.estado).toBe('nudged')
    x.db.apagaTarefa(t.id)
    await x.z.zela(x.w.id)
    expect(x.tab.porChave(x.w.id, `tarefa:${t.id}`)?.estado).toBe('resolved')
  })

  test('the summary says what was cleaned and decided, and disappears when nothing happened', () => {
    const texto = resumoDaSemana(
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
    expect(texto).toContain(
      'Cleaned on my own: 2 work copy(ies), 1 branch(es) already on the remote, 1 unused clone(s) (2,0 GB).',
    )
    expect(texto).toContain('Team decisions: 1 discontinued, 1 for later.')
    expect(texto).toContain('Open: 1 waiting for a decision, 1 with the agents.')
    expect(resumoDaSemana([], [])).toBeNull()
  })

  test('a week after the janitor joins, it sends the summary once', async () => {
    const x = cena()
    await x.z.zela(x.w.id)
    x.db.registra({
      workspaceId: x.w.id,
      tipo: 'zeladoria.limpeza',
      atorTipo: 'sistema',
      atorId: null,
      resumo: 'limpou',
      dados: { removidas: ['a', 'b'] },
    })
    x.avanca(8 * DIA)
    await x.z.zela(x.w.id)
    const resumos = x.postadas.filter((p) => p.texto.startsWith('The organization week'))
    expect(resumos).toHaveLength(1)
    expect(resumos[0]?.texto).toContain('2 work copy(ies)')
    x.avanca(HORA)
    await x.z.zela(x.w.id)
    expect(x.postadas.filter((p) => p.texto.startsWith('The organization week'))).toHaveLength(1)
  })
})
