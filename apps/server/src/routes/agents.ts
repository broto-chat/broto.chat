import { readFile } from 'node:fs/promises'
import { dentro, pastaDoAgente } from '@broto/engine'
import {
  type Access,
  type Agent,
  automaticAppearance,
  automaticExpression,
  editsManagerPrompt,
  englishToolList,
  raisesManagement,
  type Workspace,
} from '@broto/types'
import { z } from 'zod'
import { bestBrain } from '../bestBrain'
import type { RouteContext } from '../http/context'
import { fileHeaders } from '../http/file'
import { body, ofWs, RequestError } from '../http/request'
import { agentSchema, policySchema, validateLocalOnly, validateReserveModel } from '../http/schemas'

export function agentsRoutes({
  w,
  cfg,
  db,
  chaves,
  ambiente,
  loginsClaude,
  avisa,
  motor,
  validaOrganizacao,
  leitor,
  visao,
  doEscopo,
  registraMudancaDaTela,
  exige,
  exigeGerencia,
  exigeFalar,
}: RouteContext) {
  w.get('/agents', (c) =>
    c.json(doEscopo(c, db.agents(c.get('workspace').id, c.req.query('arquivados') === '1'), (a) => a.id)),
  )

  const validateReserveAccounts = (
    ws: Workspace,
    list: { provedor: string; contaId?: string | null }[] | undefined,
  ) => {
    for (const m of list ?? []) {
      if (!m.contaId) continue
      const account = db.aiAccount(m.contaId)
      if (!account || account.workspaceId !== ws.id)
        throw new RequestError(400, 'The fallback account does not exist in this workspace.')
      if (account.provedor !== m.provedor)
        throw new RequestError(400, "The fallback provider is not the chosen account's provider.")
    }
  }

  const grantsManagement = (level: Access | undefined) => !!level && level !== 'none'

  w.post('/agents', async (c) => {
    const ws = c.get('workspace')
    exige(c, 'agentes.criar')
    const b = await body(c, agentSchema)
    if (grantsManagement(b.acessos?.management)) exige(c, 'workspace.ajustes')
    const sent = (await c.req.json().catch(() => ({}))) as Record<string, unknown>
    if (!('provedor' in sent)) {
      const sources = { db, cfg, chaves, ambiente, loginsClaude }
      const chosen = b.somenteLocal ? null : ws.ajustes.cerebroPadrao
      Object.assign(b, chosen ?? (await bestBrain(sources, ws.id, b.somenteLocal)))
    }
    if (db.agentByName(ws.id, b.nome))
      throw new RequestError(409, 'An agent named {name} already exists.', { name: b.nome })
    if (b.setorId) ofWs(db.department(b.setorId), ws)
    if (b.somenteLocal) validateLocalOnly(b.provedor, b.reserva, b.modeloReserva)
    validateReserveModel(b.modeloReserva)
    validateReserveAccounts(ws, b.modeloReserva)
    const { somenteLocal, modeloReserva, politicaTroca, ...resto } = b
    const auto =
      b.chapeu === undefined && !('cor' in sent)
        ? automaticAppearance(db.agents(ws.id).map((x) => ({ chapeu: x.chapeu, cor: x.cor })))
        : null
    const expression = resto.expressao ?? automaticExpression(db.agents(ws.id).map((x) => x.expressao))
    let a = db.createAgent(ws.id, {
      ...resto,
      expressao: expression,
      ...(auto ?? {}),
      setorId: b.setorId ?? null,
      responsavelId: c.get('pessoa').id,
      criadoPor: c.get('pessoa').id,
    })
    if (somenteLocal || modeloReserva?.length || politicaTroca)
      a = db.updateAgent(a.id, { somenteLocal: !!somenteLocal, modeloReserva, politicaTroca }) as Agent
    db.register({
      workspaceId: ws.id,
      tipo: 'agente.criado',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Created the agent ${a.nome}`,
      dados: { agenteId: a.id },
    })
    registraMudancaDaTela(c, {
      alvoTipo: 'agente',
      alvoId: a.id,
      alvoNome: a.nome,
      acao: 'criar',
      antes: null,
      depois: { nome: a.nome, funcao: a.funcao, provedor: a.provedor, modelo: a.modelo },
    })
    avisa(ws.id, { tipo: 'agente', agente: a })
    const dm = motor.direct(ws.id, c.get('pessoa').id, a)
    return c.json({ agente: a, conversaId: dm.id }, 201)
  })

  w.get('/agents/:id', (c) => {
    const ws = c.get('workspace')
    const a = ofWs(db.agent(c.req.param('id')), ws)
    if (!visao(c).ve(a.id)) throw new RequestError(404, 'Not found.')
    const week = Date.now() - 7 * 86_400_000
    return c.json({
      agente: a,
      execucoes: db.runs(ws.id, { agenteId: a.id, limite: 20 }).map(leitor(c).execucao),
      rotinas: db.routines(ws.id).filter((r) => r.agenteId === a.id),
      uso: db.usage(ws.id, week).find((u) => u.agenteId === a.id) ?? { execucoes: 0, entrada: 0, saida: 0 },
    })
  })

  w.patch('/agents/:id', async (c) => {
    const ws = c.get('workspace')
    const before = ofWs(db.agent(c.req.param('id')), ws)
    const b = await body(
      c,
      agentSchema.partial().extend({
        sempreAprovado: z.array(z.string()).transform(englishToolList).optional(),
        autonomia: policySchema.optional(),
      }),
    )
    const sent = (await c.req.json().catch(() => ({}))) as Record<string, unknown>
    const changes = Object.fromEntries(Object.entries(b).filter(([k]) => k in sent)) as Partial<Agent>
    if (changes.autonomia) exige(c, 'autonomia.gerenciar')
    if (
      (changes.acessos && raisesManagement(before, changes.acessos, ws.ajustes.principalId)) ||
      editsManagerPrompt(before, changes, ws.ajustes.principalId)
    )
      exige(c, 'workspace.ajustes')
    if (
      changes.nome &&
      changes.nome.toLowerCase() !== before.nome.toLowerCase() &&
      db.agentByName(ws.id, changes.nome)
    ) {
      throw new RequestError(409, 'An agent named {name} already exists.', { name: changes.nome })
    }
    if (changes.maquinaId) ofWs(db.machine(changes.maquinaId), ws)
    validaOrganizacao(ws, before, changes)
    exigeGerencia(c, before)
    const final = { ...before, ...changes }
    if (final.somenteLocal) validateLocalOnly(final.provedor, final.reserva, final.modeloReserva)
    validateReserveModel(changes.modeloReserva)
    validateReserveAccounts(ws, changes.modeloReserva)
    if (changes.provedor && changes.provedor !== before.provedor && changes.contaIaId === undefined)
      changes.contaIaId = null
    if (changes.contaIaId) {
      exige(c, 'chaves.ia')
      const account = db.aiAccount(changes.contaIaId)
      if (!account || account.workspaceId !== ws.id || account.removidaEm)
        throw new RequestError(400, 'That AI account does not exist in this workspace.')
      if (account.provedor !== final.provedor)
        throw new RequestError(
          400,
          "The account belongs to another provider. Change the agent's provider or pick another account.",
        )
    }
    const a = db.updateAgent(before.id, changes) as Agent
    const fields = Object.keys(changes).join(', ')
    const changed = Object.keys(changes).filter(
      (k) => JSON.stringify(changes[k as keyof Agent]) !== JSON.stringify(before[k as keyof Agent]),
    )
    if (changed.length)
      registraMudancaDaTela(c, {
        alvoTipo: 'agente',
        alvoId: a.id,
        alvoNome: before.nome,
        acao: 'alterar',
        antes: Object.fromEntries(changed.map((k) => [k, before[k as keyof Agent]])),
        depois: Object.fromEntries(changed.map((k) => [k, changes[k as keyof Agent]])),
      })
    db.register({
      workspaceId: ws.id,
      tipo: 'agente.alterado',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Changed ${fields} of ${a.nome}`,
      dados: {
        agenteId: a.id,
        antes: Object.fromEntries(Object.keys(changes).map((k) => [k, before[k as keyof Agent]])),
      },
    })
    avisa(ws.id, { tipo: 'agente', agente: a })
    return c.json(a)
  })

  w.post('/agents/:id/duplicate', (c) => {
    const ws = c.get('workspace')
    exige(c, 'agentes.criar')
    const a = ofWs(db.agent(c.req.param('id')), ws)
    if (grantsManagement(a.acessos.management)) exige(c, 'workspace.ajustes')
    let n = `${a.nome} 2`
    for (let i = 3; db.agentByName(ws.id, n); i++) n = `${a.nome} ${i}`
    const fresh = db.createAgent(ws.id, {
      nome: n,
      funcao: a.funcao,
      cor: a.cor,
      expressao: a.expressao,
      instrucoes: a.instrucoes,
      provedor: a.provedor,
      modelo: a.modelo,
      esforco: a.esforco,
      acessos: a.acessos,
      reserva: a.reserva,
      responsavelId: c.get('pessoa').id,
      setorId: a.setorId,
      criadoPor: c.get('pessoa').id,
    })
    db.updateAgent(fresh.id, {
      respondeA: a.respondeA,
      quemFala: a.quemFala,
      sitesLiberados: a.sitesLiberados,
      limiteMensal: a.limiteMensal,
      limiteExecucoes: a.limiteExecucoes,
      somenteLocal: a.somenteLocal,
      modeloReserva: a.modeloReserva,
      politicaTroca: a.politicaTroca,
      sempreAprovado: a.sempreAprovado,
    })
    const ready = db.agent(fresh.id) as Agent
    db.register({
      workspaceId: ws.id,
      tipo: 'agente.criado',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Duplicated ${a.nome} as ${n}`,
      dados: { agenteId: fresh.id, origem: a.id },
    })
    avisa(ws.id, { tipo: 'agente', agente: ready })
    const conversation = motor.direct(ws.id, c.get('pessoa').id, ready)
    return c.json({ agente: ready, conversaId: conversation.id }, 201)
  })

  w.get('/agents/:id/versions', (c) => {
    const ws = c.get('workspace')
    const a = ofWs(db.agent(c.req.param('id')), ws)
    const versions = db
      .events(ws.id, 200, { tipo: 'agente.alterado', dado: ['agenteId', a.id] })
      .filter((e) => typeof (e.dados.antes as Record<string, unknown> | undefined)?.instrucoes === 'string')
      .map((e) => ({
        em: e.criadoEm,
        por: e.atorId ? (db.person(e.atorId)?.nome ?? '?') : 'Sistema',
        instrucoes: (e.dados.antes as { instrucoes: string }).instrucoes,
      }))
    return c.json(versions)
  })

  w.post('/agents/:id/archive', (c) => {
    const ws = c.get('workspace')
    exigeGerencia(c, db.agent(c.req.param('id')))
    const a = ofWs(db.agent(c.req.param('id')), ws)
    const fresh = db.updateAgent(a.id, { arquivado: true, estado: 'sleeping' }) as Agent
    if (ws.ajustes.principalId === a.id) db.updateWorkspace(ws.id, { ajustes: { principalId: null } })
    db.register({
      workspaceId: ws.id,
      tipo: 'agente.arquivado',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Archived ${a.nome}`,
      dados: { agenteId: a.id },
    })
    avisa(ws.id, { tipo: 'agente', agente: fresh })
    return c.json(fresh)
  })

  w.post('/agents/:id/conversation', (c) => {
    const ws = c.get('workspace')
    const a = ofWs(db.agent(c.req.param('id')), ws)
    exigeFalar(c, a)
    return c.json(motor.direct(ws.id, c.get('pessoa').id, a))
  })

  w.get('/agents/:id/files', async (c) => {
    const ws = c.get('workspace')
    const a = ofWs(db.agent(c.req.param('id')), ws)
    const folder = pastaDoAgente(cfg.DATA_DIR, a.id)
    const { readdir, mkdir, stat } = await import('node:fs/promises')
    const target = dentro(folder, c.req.query('pasta') ?? '.')
    await mkdir(target, { recursive: true })
    const items = await readdir(target, { withFileTypes: true })
    const list = await Promise.all(
      items.map(async (i) => ({
        nome: i.name,
        pasta: i.isDirectory(),
        tamanho: i.isDirectory() ? 0 : (await stat(`${target}/${i.name}`)).size,
      })),
    )
    return c.json(list.sort((x, y) => Number(y.pasta) - Number(x.pasta) || x.nome.localeCompare(y.nome)))
  })

  w.get('/agents/:id/file', async (c) => {
    const ws = c.get('workspace')
    const a = ofWs(db.agent(c.req.param('id')), ws)
    const target = dentro(pastaDoAgente(cfg.DATA_DIR, a.id), c.req.query('caminho') ?? '')
    const content = await readFile(target).catch(() => null)
    if (!content) throw new RequestError(404, 'File not found.')
    return new Response(content, { headers: fileHeaders(target, content) })
  })
}
