import { describe, expect, test } from 'bun:test'
import { Banco } from '@broto/db'
import { type Agente, chaveApp, type Execucao, montaCaixa } from '@broto/tipos'
import {
  acionaVerificador,
  escolheVerificador,
  escreveNoGithub,
  MAX_PEDIDOS_POR_PR,
  voltaAoAutor,
} from './acionaVerificador'
import type { Contexto } from './ferramentas/comum'
import { faltaVeredito } from './verificarPr'

function time() {
  const db = new Banco()
  const p = db.criaPessoa('av@b.c', 'Ana', 'x')
  const w = db.criaWorkspace('Time', p.id)
  const github = db.criaConexao({
    workspaceId: w.id,
    app: 'github',
    nome: 'GitHub',
    slug: 'github',
    transporte: 'http',
    url: 'https://api.githubcopilot.com/mcp/',
    args: [],
    autenticacao: 'github-app',
  })
  db.atualizaConexao(github.id, { estado: 'connected' })
  const dev = (nome: string, acessos: Record<string, 'nenhum' | 'ler' | 'escrever'>) =>
    db.criaAgente(w.id, {
      nome,
      funcao: 'Dev',
      cor: 'turquoise',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      responsavelId: p.id,
      acessos,
    })
  const pode = { comandos: 'escrever' as const, [chaveApp(github.id)]: 'escrever' as const }
  const caio = dev('Caio', pode)
  const execucao = db.criaExecucao({ workspaceId: w.id, agenteId: caio.id, pedido: 'juntar', pessoaId: p.id })
  const enfileiradas: Execucao[] = []
  const ctxDe = (agente: Agente, e: Execucao = execucao) =>
    ({
      db,
      agente,
      execucao: e,
      pasta: '.',
      avisa: () => {},
      partes: [],
      enfileira: (x: Execucao) => enfileiradas.push(x),
    }) as Contexto
  return { db, p, w, dev, pode, caio, ctx: ctxDe(caio), ctxDe, enfileiradas }
}

const pr = (patchId = 'p1', numero = 7) => ({
  repositorio: 'time/app',
  numero,
  ramo: 'feat/x',
  patchId,
  autores: new Set<string>(),
})

describe('quem verifica', () => {
  test('picks who can run commands and is not the author, with the shortest queue', () => {
    const { db, dev, pode, caio } = time()
    const bia = dev('Bia', pode)
    const leo = dev('Leo', pode)
    dev('Sem terminal', { [Object.keys(pode)[1] as string]: 'escrever' })
    dev('Sem GitHub', { comandos: 'escrever' })
    const base = {
      agentes: db.agentes(caio.workspaceId),
      principalId: null,
      github: (a: Agente) => escreveNoGithub(db, a),
    }
    const fila = (id: string) => (id === bia.id ? 2 : 0)
    expect(escolheVerificador({ ...base, autores: new Set([caio.id]), fila })?.id).toBe(leo.id)
    expect(escolheVerificador({ ...base, autores: new Set([caio.id, leo.id]), fila })?.id).toBe(bia.id)
    expect(escolheVerificador({ ...base, autores: new Set([caio.id, leo.id, bia.id]), fila })).toBeNull()
  })

  test('with only the author on the team, nobody is chosen and the person is told', () => {
    const { db, p, w, ctx, enfileiradas, caio } = time()
    const r = acionaVerificador(ctx, pr())
    expect(r).toContain('They were already notified')
    expect(enfileiradas).toHaveLength(0)
    const pedido = db.pedidoVerificacao(w.id, 'time/app', 'p1')
    expect(pedido).toMatchObject({ estado: 'no_candidate', verificadorId: null, autorId: caio.id })
    const itens = montaCaixa({
      pessoa: p,
      agentes: db.agentes(w.id),
      conversas: [],
      pessoas: [],
      aprovacoes: [],
      mensagens: [],
      execucoes: [],
      entregas: [],
      tarefas: [],
      paginas: [],
      verificacoesParadas: db.pedidosRecentes(w.id, 0),
      desde: 0,
    })
    expect(itens).toEqual([
      expect.objectContaining({ tipo: 'verificacao', pendente: true, alvo: { tela: 'operacao' } }),
    ])
  })
})

describe('acionar o verificador', () => {
  test('queues a task for someone who is not the author, with the instructions', () => {
    const { db, w, dev, pode, ctx, enfileiradas, caio } = time()
    const bia = dev('Bia', pode)
    const r = acionaVerificador(ctx, { ...pr(), autores: new Set([caio.id]) })
    expect(r).toContain('I asked Bia')
    expect(enfileiradas).toHaveLength(1)
    const x = enfileiradas[0] as Execucao
    expect(x.agenteId).toBe(bia.id)
    expect(x.conversaId).toBeNull()
    expect(x.pedido).toContain('preparar_copia')
    expect(x.pedido).toContain('verificar_pr')
    expect(db.tarefa(x.tarefaId as string)).toMatchObject({ agenteId: bia.id, estado: 'doing' })
    expect(db.pedidoVerificacao(w.id, 'time/app', 'p1')).toMatchObject({
      estado: 'requested',
      verificadorId: bia.id,
    })
  })

  test('the same PR with the same patch-id does not generate two requests', () => {
    const { db, w, dev, pode, ctx, enfileiradas } = time()
    dev('Bia', pode)
    acionaVerificador(ctx, pr())
    const segunda = acionaVerificador(ctx, pr())
    expect(segunda).toContain('I already asked Bia')
    expect(enfileiradas).toHaveLength(1)
    expect(db.pedidosDoPr(w.id, 'time/app', 7)).toHaveLength(1)
  })

  test('a verifier that finished without a verdict does not get another request: the person is notified', () => {
    const { db, w, dev, pode, ctx, enfileiradas } = time()
    dev('Bia', pode)
    acionaVerificador(ctx, pr())
    db.atualizaExecucao((enfileiradas[0] as Execucao).id, { estado: 'ready' })
    expect(acionaVerificador(ctx, pr())).toContain('finished without giving a verdict')
    expect(db.pedidoVerificacao(w.id, 'time/app', 'p1')?.estado).toBe('no_verdict')
    expect(enfileiradas).toHaveLength(1)
  })

  test(`after ${MAX_PEDIDOS_POR_PR} requests on the same PR, it stops and calls the person`, () => {
    const { db, w, dev, pode, ctx, enfileiradas } = time()
    dev('Bia', pode)
    for (let i = 0; i < MAX_PEDIDOS_POR_PR; i++) acionaVerificador(ctx, pr(`p${i}`))
    expect(acionaVerificador(ctx, pr('outro'))).toContain(`${MAX_PEDIDOS_POR_PR} verification requests`)
    expect(enfileiradas).toHaveLength(MAX_PEDIDOS_POR_PR)
    expect(db.pedidoVerificacao(w.id, 'time/app', 'outro')?.estado).toBe('exhausted')
  })

  test('respects the level: below 2 it does not trigger', () => {
    const { db, w, caio } = time()
    const pedido = {
      db,
      workspaceId: w.id,
      repositorio: 'time/app',
      ramo: 'feat/x',
      agente: caio.id,
      chamar: 'Chame a pessoa.',
      pr: { patchId: 'p1', ramo: 'feat/x', numero: 7 },
    }
    expect(faltaVeredito({ ...pedido, nivel: 1 })).toBeNull()
    const falta = faltaVeredito({ ...pedido, nivel: 2 })
    expect(falta?.aciona).toMatchObject({ repositorio: 'time/app', numero: 7, patchId: 'p1' })
    expect(falta?.aciona?.autores.has(caio.id)).toBe(true)
  })

  test('the verdict goes back to the author only once', () => {
    const { dev, pode, ctx, ctxDe, enfileiradas, caio } = time()
    const bia = dev('Bia', pode)
    acionaVerificador(ctx, pr())
    const daBia = ctxDe(bia, enfileiradas[0] as Execucao)
    const v = { repositorio: 'time/app', patchId: 'p1', numero: 7, aprovado: true, motivo: 'faz o que diz' }
    voltaAoAutor(daBia, v)
    voltaAoAutor(daBia, v)
    expect(enfileiradas).toHaveLength(2)
    expect(enfileiradas[1]).toMatchObject({ agenteId: caio.id })
    expect((enfileiradas[1] as Execucao).pedido).toContain('Try to merge again')
  })
})
