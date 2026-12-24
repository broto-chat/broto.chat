import { describe, expect, test } from 'bun:test'
import { Db } from '@broto/db'
import { type Agent, appKey, buildInbox, type Run } from '@broto/types'
import type { Context } from './tools/common'
import {
  chooseVerifier,
  MAX_REQUESTS_BY_PR,
  rollbackOnAuthor,
  triggerVerifier,
  writeInGithub,
} from './triggerVerifier'
import { faltaVeredito } from './verifyPr'

function time() {
  const db = new Db()
  const p = db.createPerson('av@b.c', 'Ana', 'x')
  const w = db.createWorkspace('Time', p.id)
  const github = db.createConnection({
    workspaceId: w.id,
    app: 'github',
    nome: 'GitHub',
    slug: 'github',
    transporte: 'http',
    url: 'https://api.githubcopilot.com/mcp/',
    args: [],
    autenticacao: 'github-app',
  })
  db.updateConnection(github.id, { estado: 'connected' })
  const dev = (name: string, accesses: Record<string, 'nenhum' | 'ler' | 'escrever'>) =>
    db.createAgent(w.id, {
      nome: name,
      funcao: 'Dev',
      cor: 'turquoise',
      instrucoes: '',
      provedor: 'demo',
      modelo: 'demo',
      responsavelId: p.id,
      acessos: accesses,
    })
  const can = { comandos: 'escrever' as const, [appKey(github.id)]: 'escrever' as const }
  const caio = dev('Caio', can)
  const getRun = db.createRun({ workspaceId: w.id, agenteId: caio.id, pedido: 'juntar', pessoaId: p.id })
  const queued: Run[] = []
  const ctxOf = (agent: Agent, e: Run = getRun) =>
    ({
      db,
      agente: agent,
      execucao: e,
      pasta: '.',
      avisa: () => {},
      partes: [],
      enfileira: (x: Run) => queued.push(x),
    }) as Context
  return { db, p, w, dev, pode: can, caio, ctx: ctxOf(caio), ctxDe: ctxOf, enfileiradas: queued }
}

const pr = (patchId = 'p1', number = 7) => ({
  repositorio: 'time/app',
  numero: number,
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
      agentes: db.agents(caio.workspaceId),
      principalId: null,
      github: (a: Agent) => writeInGithub(db, a),
    }
    const queue = (id: string) => (id === bia.id ? 2 : 0)
    expect(chooseVerifier({ ...base, autores: new Set([caio.id]), fila: queue })?.id).toBe(leo.id)
    expect(chooseVerifier({ ...base, autores: new Set([caio.id, leo.id]), fila: queue })?.id).toBe(bia.id)
    expect(chooseVerifier({ ...base, autores: new Set([caio.id, leo.id, bia.id]), fila: queue })).toBeNull()
  })

  test('with only the author on the team, nobody is chosen and the person is told', () => {
    const { db, p, w, ctx, enfileiradas, caio } = time()
    const r = triggerVerifier(ctx, pr())
    expect(r).toContain('They were already notified')
    expect(enfileiradas).toHaveLength(0)
    const request = db.checkRequest(w.id, 'time/app', 'p1')
    expect(request).toMatchObject({ estado: 'no_candidate', verificadorId: null, autorId: caio.id })
    const items = buildInbox({
      pessoa: p,
      agentes: db.agents(w.id),
      conversas: [],
      pessoas: [],
      aprovacoes: [],
      mensagens: [],
      execucoes: [],
      entregas: [],
      tarefas: [],
      paginas: [],
      verificacoesParadas: db.recentRequests(w.id, 0),
      desde: 0,
    })
    expect(items).toEqual([
      expect.objectContaining({ tipo: 'verificacao', pendente: true, alvo: { tela: 'operacao' } }),
    ])
  })
})

describe('acionar o verificador', () => {
  test('queues a task for someone who is not the author, with the instructions', () => {
    const { db, w, dev, pode, ctx, enfileiradas, caio } = time()
    const bia = dev('Bia', pode)
    const r = triggerVerifier(ctx, { ...pr(), autores: new Set([caio.id]) })
    expect(r).toContain('I asked Bia')
    expect(enfileiradas).toHaveLength(1)
    const x = enfileiradas[0] as Run
    expect(x.agenteId).toBe(bia.id)
    expect(x.conversaId).toBeNull()
    expect(x.pedido).toContain('preparar_copia')
    expect(x.pedido).toContain('verificar_pr')
    expect(db.task(x.tarefaId as string)).toMatchObject({ agenteId: bia.id, estado: 'doing' })
    expect(db.checkRequest(w.id, 'time/app', 'p1')).toMatchObject({
      estado: 'requested',
      verificadorId: bia.id,
    })
  })

  test('the same PR with the same patch-id does not generate two requests', () => {
    const { db, w, dev, pode, ctx, enfileiradas } = time()
    dev('Bia', pode)
    triggerVerifier(ctx, pr())
    const second = triggerVerifier(ctx, pr())
    expect(second).toContain('I already asked Bia')
    expect(enfileiradas).toHaveLength(1)
    expect(db.prRequests(w.id, 'time/app', 7)).toHaveLength(1)
  })

  test('a verifier that finished without a verdict does not get another request: the person is notified', () => {
    const { db, w, dev, pode, ctx, enfileiradas } = time()
    dev('Bia', pode)
    triggerVerifier(ctx, pr())
    db.updateRun((enfileiradas[0] as Run).id, { estado: 'ready' })
    expect(triggerVerifier(ctx, pr())).toContain('finished without giving a verdict')
    expect(db.checkRequest(w.id, 'time/app', 'p1')?.estado).toBe('no_verdict')
    expect(enfileiradas).toHaveLength(1)
  })

  test(`after ${MAX_REQUESTS_BY_PR} requests on the same PR, it stops and calls the person`, () => {
    const { db, w, dev, pode, ctx, enfileiradas } = time()
    dev('Bia', pode)
    for (let i = 0; i < MAX_REQUESTS_BY_PR; i++) triggerVerifier(ctx, pr(`p${i}`))
    expect(triggerVerifier(ctx, pr('outro'))).toContain(`${MAX_REQUESTS_BY_PR} verification requests`)
    expect(enfileiradas).toHaveLength(MAX_REQUESTS_BY_PR)
    expect(db.checkRequest(w.id, 'time/app', 'outro')?.estado).toBe('exhausted')
  })

  test('respects the level: below 2 it does not trigger', () => {
    const { db, w, caio } = time()
    const request = {
      db,
      workspaceId: w.id,
      repositorio: 'time/app',
      ramo: 'feat/x',
      agente: caio.id,
      chamar: 'Chame a pessoa.',
      pr: { patchId: 'p1', ramo: 'feat/x', numero: 7 },
    }
    expect(faltaVeredito({ ...request, nivel: 1 })).toBeNull()
    const miss = faltaVeredito({ ...request, nivel: 2 })
    expect(miss?.aciona).toMatchObject({ repositorio: 'time/app', numero: 7, patchId: 'p1' })
    expect(miss?.aciona?.autores.has(caio.id)).toBe(true)
  })

  test('the verdict goes back to the author only once', () => {
    const { dev, pode, ctx, ctxDe, enfileiradas, caio } = time()
    const bia = dev('Bia', pode)
    triggerVerifier(ctx, pr())
    const ofBia = ctxDe(bia, enfileiradas[0] as Run)
    const v = { repositorio: 'time/app', patchId: 'p1', numero: 7, aprovado: true, motivo: 'faz o que diz' }
    rollbackOnAuthor(ofBia, v)
    rollbackOnAuthor(ofBia, v)
    expect(enfileiradas).toHaveLength(2)
    expect(enfileiradas[1]).toMatchObject({ agenteId: caio.id })
    expect((enfileiradas[1] as Run).pedido).toContain('Try to merge again')
  })
})
