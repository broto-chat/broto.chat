import { VERSION } from '@broto/config'
import { lerLaco } from '@broto/engine'
import {
  buildInbox,
  buildLoop,
  buildOperation,
  buildPanelPrs,
  canApprove,
  type Id,
  inLanguage,
  type LoopResponse,
  permissionsOf,
  type Run,
  requestDestination,
  type Workspace,
} from '@broto/types'
import type { Context } from 'hono'
import { z } from 'zod'
import { buildHealth, type LastCopy, type VersionState } from '../health'
import type { RouteContext } from '../http/context'
import { requestLanguage, tr } from '../http/language'
import { body, RequestError, type Vars } from '../http/request'
import { withDescription } from '../http/schemas'

export function inboxRoutes({
  w,
  cfg,
  db,
  motor,
  apps,
  contextoDe,
  leitor,
  entregasPara,
  doEscopo,
  notasDoEscopo,
  exige,
  disco,
  buscaGithub,
}: RouteContext) {
  const requestsOf = (ws: Workspace, personId: Id) => {
    const permissionSet = permissionsOf(contextoDe(ws, personId))
    const departments = db.departments(ws.id)
    return db.approvals(ws.id, 'pending').filter((approval) => {
      const a = db.agent(approval.agenteId)
      if (!a) return permissionSet.has('agentes.aprovar')
      if (!requestDestination(a, departments)) return permissionSet.has('agentes.aprovar')
      return canApprove(personId, a, departments, new Set())
    })
  }

  w.get('/home', (c) => {
    const ws = c.get('workspace')
    const dayStart = new Date().setHours(0, 0, 0, 0)
    const l = leitor(c)
    return c.json({
      aprovacoes: requestsOf(ws, c.get('pessoa').id),
      ativas: doEscopo(
        c,
        db.runs(ws.id, { estados: ['running', 'queued', 'waiting'] }),
        (e) => e.agenteId,
      ).map(l.execucao),
      entregas: db.deliveries(ws.id, 100).filter(entregasPara(c)).slice(0, 6),
      rotinas: db
        .routines(ws.id)
        .filter(
          (r) =>
            (r.proximaEm && r.proximaEm < dayStart + 86_400_000) || (r.ultimaEm && r.ultimaEm >= dayStart),
        )
        .map(withDescription),
    })
  })

  const proposalsOf = (ws: Workspace, personId: Id) => {
    const permissionSet = permissionsOf(contextoDe(ws, personId))
    const gere = permissionSet.has('agentes.editar') || permissionSet.has('workspace.ajustes')
    return db
      .proposals(ws.id, 'open')
      .filter((x) => gere || (x.execucaoId && db.getRun(x.execucaoId)?.pessoaId === personId))
  }

  const healthOf = (c: Context<{ Variables: Vars }>, ws: Workspace) =>
    buildHealth(
      {
        versao: VERSION,
        canal: cfg.CANAL,
        publicUrl: cfg.PUBLIC_URL,
        versaoRegistrada: db.serverState<VersionState>('versao')?.valor ?? null,
        copia: db.serverState<LastCopy>('copia')?.valor ?? null,
        disco: disco?.(cfg.DATA_DIR) ?? null,
        maquinas: db.machines(ws.id),
        agora: Date.now(),
      },
      requestLanguage(c),
    )

  const inboxOf = (c: Context<{ Variables: Vars }>) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const state = db.inboxState(ws.id, p.id)
    const since = Date.now() - 14 * 86_400_000
    const conversations = db.conversationsOf(ws.id, p.id)
    const my = new Set(conversations.map((x) => x.id))
    const language = requestLanguage(c)
    const data = {
      pessoa: p,
      agentes: db.agents(ws.id, true),
      conversas: conversations,
      pessoas: db.members(ws.id),
      aprovacoes: requestsOf(ws, p.id),
      mensagens: db.messagesWithMention(ws.id, since).filter((m) => my.has(m.conversaId)),
      perguntas: db.messagesWithOpenChoice(ws.id, since).filter((m) => my.has(m.conversaId)),
      enquetes: db.messagesWithOpenPoll().filter((m) => my.has(m.conversaId)),
      threads: db.threadsResponsesOf(ws.id, p.id, since).filter((m) => my.has(m.conversaId)),
      execucoes: doEscopo(
        c,
        db
          .runs(ws.id, { estados: ['failed'], limite: 30 })
          .filter((e) => !e.conversaId || my.has(e.conversaId)),
        (e) => e.agenteId,
      ),
      entregas: db.deliveries(ws.id, 40).filter(entregasPara(c)),
      tarefas: doEscopo(c, db.tasks(ws.id), (t) => t.agenteId),
      paginas: notasDoEscopo(c, db.pages(ws.id)),
      propostas: proposalsOf(ws, p.id),
      verificacoesParadas: db
        .recentRequests(ws.id, since)
        .filter((x) => x.pessoaId === p.id || permissionsOf(contextoDe(ws, p.id)).has('workspace.ajustes')),
      avisosServidor: permissionsOf(contextoDe(ws, p.id)).has('workspace.ajustes')
        ? healthOf(c, ws)
            .linhas.filter((l) => l.estado === 'problema')
            .map((l) => ({
              chave: `sv:${l.id}`,
              titulo: `${tr(c, 'Server')}: ${l.titulo}`,
              texto: `${l.detalhe}${l.acao ? `. ${l.acao.rotulo}.` : ''}`,
              em: Date.now(),
            }))
        : [],
      desde: since,
    }
    const items = inLanguage(language, () => buildInbox(data)).filter(
      (i) => i.pendente || !state.arquivadas.includes(i.chave),
    )
    return { itens: items, vistaEm: state.vistaEm }
  }

  w.get('/server/health', (c) => {
    exige(c, 'workspace.ajustes')
    return c.json(healthOf(c, c.get('workspace')))
  })

  w.get('/inbox', (c) => c.json(inboxOf(c)))

  w.get('/operation', (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const my = new Set(db.conversationsOf(ws.id, p.id).map((x) => x.id))
    const now = Date.now()
    const seen = (e: Run) =>
      e.conversaId && !my.has(e.conversaId) ? { ...e, titulo: "Other people's conversation" } : e
    const panel = buildOperation({
      capacidade: motor.capacidade,
      agentes: db.agents(ws.id, true),
      ativas: db.runs(ws.id, { estados: ['queued', 'running', 'waiting'], limite: 500 }).map(seen),
      terminadas: db
        .runs(ws.id, { estados: ['ready', 'failed', 'stopped'], limite: 2000 })
        .filter((e) => e.atualizadoEm >= now - 86_400_000)
        .map(seen),
      verificacoes: db.events(ws.id, 1000, { tipo: 'contrato.verificado', desde: now - 30 * 86_400_000 }),
      prs: buildPanelPrs({
        vereditos: db.recentVerdicts(ws.id, now - 7 * 86_400_000),
        pedidos: db.recentRequests(ws.id, now - 7 * 86_400_000),
        autoria: db.recentAuthorship(ws.id, now - 7 * 86_400_000),
        agentes: db.agents(ws.id, true),
        agora: now,
      }),
    })
    return c.json(panel)
  })

  const cacheLoop = new Map<string, { em: number; r: LoopResponse }>()
  w.get('/operation/loop', async (c) => {
    const ws = c.get('workspace')
    const repo = c.req.query('repo') ?? ''
    const now = Date.now()
    const events = db.events(ws.id, 1000, { tipo: 'contrato.verificado', desde: now - 30 * 86_400_000 })
    const fromRepo = events.filter((e) => e.dados.repositorio === repo)
    if (!fromRepo.length) return c.json({ erro: tr(c, 'project without checks on this team') }, 404)
    const key = `${ws.id}:${repo}`
    const saved = cacheLoop.get(key)
    if (saved && now - saved.em < 5 * 60_000) return c.json(saved.r)
    const token = await apps.teamTokenGithub(ws.id).catch(() => null)
    let r: LoopResponse
    if (!token) r = { ok: false, motivo: tr(c, 'connect the team GitHub to see this project deliveries') }
    else {
      const read = await lerLaco({
        repositorio: repo,
        token,
        agora: now,
        ...(buscaGithub
          ? {
              rede: {
                fetch: (u, i) => (buscaGithub as typeof fetch)(u, i),
                resolver: async () => ['140.82.112.6'],
              },
            }
          : {}),
      })
      r = read.ok
        ? {
            ok: true,
            laco: buildLoop({
              repositorio: repo,
              principal: read.principal,
              contrato: read.contrato,
              commits: read.commits,
              verificacoes: fromRepo.slice(0, 20).map((e) => e.dados.ok === true),
              agora: now,
            }),
          }
        : { ok: false, motivo: read.motivo }
    }
    cacheLoop.set(key, { em: now, r })
    if (cacheLoop.size > 200) cacheLoop.delete(cacheLoop.keys().next().value as string)
    return c.json(r)
  })

  w.post('/inbox/viewed', (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    db.changeInbox(ws.id, p.id, { vistaEm: Date.now() })
    return c.json(inboxOf(c))
  })

  w.post('/inbox/archive', async (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const b = await body(c, z.object({ chaves: z.array(z.string().max(200)).max(200) }))
    const current = db.inboxState(ws.id, p.id).arquivadas
    db.changeInbox(ws.id, p.id, { arquivadas: [...new Set([...current, ...b.chaves])] })
    return c.json(inboxOf(c))
  })

  w.post('/inbox/unarchive', async (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const b = await body(c, z.object({ chaves: z.array(z.string().max(200)).max(200) }))
    const back = new Set(b.chaves)
    const current = db.inboxState(ws.id, p.id).arquivadas
    db.changeInbox(ws.id, p.id, { arquivadas: current.filter((k) => !back.has(k)) })
    return c.json(inboxOf(c))
  })

  const deviceOf = z.string().regex(/^[\w-]{8,64}$/)
  const emailsMask = (t: string) =>
    t.replace(/([^\s@<>()]{1})[^\s@<>()]*@([^\s@<>()]+)/g, (_m, a: string, d: string) => `${a}***@${d}`)

  const summaryOf = (c: Context<{ Variables: Vars }>, device: string) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const v = db.visit(ws.id, p.id, device)
    const now = Date.now()
    const empty = {
      mostrar: false as const,
      fora: 0,
      grupos: { esperando: [], falhou: [], feito: [] },
      total: 0,
    }
    if (!v || v.ultimaVisita === 0 || now - v.ultimaVisita < 30 * 60_000) return empty
    const since = Math.max(v.ultimaVisita, v.dispensadoEm)
    const items = inboxOf(c).itens.filter((i) => i.em > since && i.tipo !== 'direta' && i.tipo !== 'thread')
    const cut = (i: (typeof items)[number]) => ({
      chave: i.chave,
      tipo: i.tipo,
      titulo: emailsMask(i.titulo).slice(0, 120),
      autor: emailsMask(i.autor).slice(0, 60),
      em: i.em,
    })
    const groups = {
      esperando: items.filter((i) => i.pendente).map(cut),
      falhou: items.filter((i) => !i.pendente && i.tipo === 'falha').map(cut),
      feito: items.filter((i) => !i.pendente && i.tipo !== 'falha').map(cut),
    }
    const total = items.length
    return { mostrar: total > 0, fora: now - v.ultimaVisita, grupos: groups, total }
  }

  w.get('/summary', (c) => {
    const d = deviceOf.safeParse(c.req.query('dispositivo'))
    if (!d.success) throw new RequestError(400, 'Invalid device.')
    return c.json(summaryOf(c, d.data))
  })

  w.post('/summary/visit', async (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const b = await body(c, z.object({ dispositivo: deviceOf }))
    db.markVisit(ws.id, p.id, b.dispositivo, { ultimaVisita: Date.now() })
    return c.json({ ok: true })
  })

  w.post('/summary/dismiss', async (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const b = await body(c, z.object({ dispositivo: deviceOf }))
    const now = Date.now()
    const previous = db.visit(ws.id, p.id, b.dispositivo)?.dispensadoEm ?? 0
    db.markVisit(ws.id, p.id, b.dispositivo, { ultimaVisita: now, dispensadoEm: now })
    if (now - previous >= 60_000) {
      db.register({
        workspaceId: ws.id,
        tipo: 'resumo.dispensado',
        atorTipo: 'person',
        atorId: p.id,
        resumo: 'Dismissed the catch-up summary',
        dados: {},
      })
    }
    return c.json({ ok: true })
  })
}
