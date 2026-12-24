import { VERSION } from '@broto/config'
import { lerLaco } from '@broto/engine'
import {
  buildInbox,
  buildLoop,
  buildOperation,
  buildPanelPrs,
  canApprove,
  type Id,
  type LoopResponse,
  permissionsOf,
  type Run,
  requestDestination,
  type Workspace,
} from '@broto/types'
import type { Context } from 'hono'
import { z } from 'zod'
import type { RouteContext } from '../http/context'
import { requestLanguage, tr } from '../http/language'
import { body, RequestError, type Vars } from '../http/request'
import { withDescription } from '../http/schemas'
import { type EstadoVersao, montaSaude, type UltimaCopia } from '../saude'

export function rotas({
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
  const pedidosDe = (ws: Workspace, pessoaId: Id) => {
    const perms = permissionsOf(contextoDe(ws, pessoaId))
    const setores = db.departments(ws.id)
    return db.approvals(ws.id, 'pending').filter((ap) => {
      const a = db.agent(ap.agenteId)
      if (!a) return perms.has('agentes.aprovar')
      if (!requestDestination(a, setores)) return perms.has('agentes.aprovar')
      return canApprove(pessoaId, a, setores, new Set())
    })
  }

  w.get('/home', (c) => {
    const ws = c.get('workspace')
    const inicioDoDia = new Date().setHours(0, 0, 0, 0)
    const l = leitor(c)
    return c.json({
      aprovacoes: pedidosDe(ws, c.get('pessoa').id),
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
            (r.proximaEm && r.proximaEm < inicioDoDia + 86_400_000) ||
            (r.ultimaEm && r.ultimaEm >= inicioDoDia),
        )
        .map(withDescription),
    })
  })

  const propostasDe = (ws: Workspace, pessoaId: Id) => {
    const perms = permissionsOf(contextoDe(ws, pessoaId))
    const gere = perms.has('agentes.editar') || perms.has('workspace.ajustes')
    return db
      .proposals(ws.id, 'open')
      .filter((x) => gere || (x.execucaoId && db.getRun(x.execucaoId)?.pessoaId === pessoaId))
  }

  const saudeDe = (c: Context<{ Variables: Vars }>, ws: Workspace) =>
    montaSaude(
      {
        versao: VERSION,
        canal: cfg.CANAL,
        publicUrl: cfg.PUBLIC_URL,
        versaoRegistrada: db.serverState<EstadoVersao>('versao')?.valor ?? null,
        copia: db.serverState<UltimaCopia>('copia')?.valor ?? null,
        disco: disco?.(cfg.DATA_DIR) ?? null,
        maquinas: db.machines(ws.id),
        agora: Date.now(),
      },
      requestLanguage(c),
    )

  const caixaDe = (c: Context<{ Variables: Vars }>) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const estado = db.inboxState(ws.id, p.id)
    const desde = Date.now() - 14 * 86_400_000
    const conversas = db.conversationsOf(ws.id, p.id)
    const minhas = new Set(conversas.map((x) => x.id))
    const itens = buildInbox({
      pessoa: p,
      agentes: db.agents(ws.id, true),
      conversas,
      pessoas: db.members(ws.id),
      aprovacoes: pedidosDe(ws, p.id),
      mensagens: db.messagesWithMention(ws.id, desde).filter((m) => minhas.has(m.conversaId)),
      perguntas: db.messagesWithOpenChoice(ws.id, desde).filter((m) => minhas.has(m.conversaId)),
      enquetes: db.messagesWithOpenPoll().filter((m) => minhas.has(m.conversaId)),
      threads: db.threadsResponsesOf(ws.id, p.id, desde).filter((m) => minhas.has(m.conversaId)),
      execucoes: doEscopo(
        c,
        db
          .runs(ws.id, { estados: ['failed'], limite: 30 })
          .filter((e) => !e.conversaId || minhas.has(e.conversaId)),
        (e) => e.agenteId,
      ),
      entregas: db.deliveries(ws.id, 40).filter(entregasPara(c)),
      tarefas: doEscopo(c, db.tasks(ws.id), (t) => t.agenteId),
      paginas: notasDoEscopo(c, db.pages(ws.id)),
      propostas: propostasDe(ws, p.id),
      verificacoesParadas: db
        .recentRequests(ws.id, desde)
        .filter((x) => x.pessoaId === p.id || permissionsOf(contextoDe(ws, p.id)).has('workspace.ajustes')),
      avisosServidor: permissionsOf(contextoDe(ws, p.id)).has('workspace.ajustes')
        ? saudeDe(c, ws)
            .linhas.filter((l) => l.estado === 'problema')
            .map((l) => ({
              chave: `sv:${l.id}`,
              titulo: `Servidor: ${l.titulo}`,
              texto: `${l.detalhe}${l.acao ? `. ${l.acao.rotulo}.` : ''}`,
              em: Date.now(),
            }))
        : [],
      desde,
    }).filter((i) => i.pendente || !estado.arquivadas.includes(i.chave))
    return { itens, vistaEm: estado.vistaEm }
  }

  w.get('/server/health', (c) => {
    exige(c, 'workspace.ajustes')
    return c.json(saudeDe(c, c.get('workspace')))
  })

  w.get('/inbox', (c) => c.json(caixaDe(c)))

  w.get('/operation', (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const minhas = new Set(db.conversationsOf(ws.id, p.id).map((x) => x.id))
    const agora = Date.now()
    const vista = (e: Run) =>
      e.conversaId && !minhas.has(e.conversaId) ? { ...e, titulo: "Other people's conversation" } : e
    const painel = buildOperation({
      capacidade: motor.capacidade,
      agentes: db.agents(ws.id, true),
      ativas: db.runs(ws.id, { estados: ['queued', 'running', 'waiting'], limite: 500 }).map(vista),
      terminadas: db
        .runs(ws.id, { estados: ['ready', 'failed', 'stopped'], limite: 2000 })
        .filter((e) => e.atualizadoEm >= agora - 86_400_000)
        .map(vista),
      verificacoes: db.events(ws.id, 1000, { tipo: 'contrato.verificado', desde: agora - 30 * 86_400_000 }),
      prs: buildPanelPrs({
        vereditos: db.recentVerdicts(ws.id, agora - 7 * 86_400_000),
        pedidos: db.recentRequests(ws.id, agora - 7 * 86_400_000),
        autoria: db.recentAuthorship(ws.id, agora - 7 * 86_400_000),
        agentes: db.agents(ws.id, true),
        agora,
      }),
    })
    return c.json(painel)
  })

  const cacheLaco = new Map<string, { em: number; r: LoopResponse }>()
  w.get('/operation/loop', async (c) => {
    const ws = c.get('workspace')
    const repo = c.req.query('repo') ?? ''
    const agora = Date.now()
    const eventos = db.events(ws.id, 1000, { tipo: 'contrato.verificado', desde: agora - 30 * 86_400_000 })
    const doRepo = eventos.filter((e) => e.dados.repositorio === repo)
    if (!doRepo.length) return c.json({ erro: tr(c, 'project without checks on this team') }, 404)
    const chave = `${ws.id}:${repo}`
    const guardado = cacheLaco.get(chave)
    if (guardado && agora - guardado.em < 5 * 60_000) return c.json(guardado.r)
    const token = await apps.teamTokenGithub(ws.id).catch(() => null)
    let r: LoopResponse
    if (!token) r = { ok: false, motivo: tr(c, 'connect the team GitHub to see this project deliveries') }
    else {
      const lido = await lerLaco({
        repositorio: repo,
        token,
        agora,
        ...(buscaGithub
          ? {
              rede: {
                fetch: (u, i) => (buscaGithub as typeof fetch)(u, i),
                resolver: async () => ['140.82.112.6'],
              },
            }
          : {}),
      })
      r = lido.ok
        ? {
            ok: true,
            laco: buildLoop({
              repositorio: repo,
              principal: lido.principal,
              contrato: lido.contrato,
              commits: lido.commits,
              verificacoes: doRepo.slice(0, 20).map((e) => e.dados.ok === true),
              agora,
            }),
          }
        : { ok: false, motivo: lido.motivo }
    }
    cacheLaco.set(chave, { em: agora, r })
    if (cacheLaco.size > 200) cacheLaco.delete(cacheLaco.keys().next().value as string)
    return c.json(r)
  })

  w.post('/inbox/viewed', (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    db.changeInbox(ws.id, p.id, { vistaEm: Date.now() })
    return c.json(caixaDe(c))
  })

  w.post('/inbox/archive', async (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const b = await body(c, z.object({ chaves: z.array(z.string().max(200)).max(200) }))
    const atual = db.inboxState(ws.id, p.id).arquivadas
    db.changeInbox(ws.id, p.id, { arquivadas: [...new Set([...atual, ...b.chaves])] })
    return c.json(caixaDe(c))
  })

  const dispositivoDe = z.string().regex(/^[\w-]{8,64}$/)
  const mascaraEmails = (t: string) =>
    t.replace(/([^\s@<>()]{1})[^\s@<>()]*@([^\s@<>()]+)/g, (_m, a: string, d: string) => `${a}***@${d}`)

  const resumoDe = (c: Context<{ Variables: Vars }>, dispositivo: string) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const v = db.visit(ws.id, p.id, dispositivo)
    const agora = Date.now()
    const vazio = {
      mostrar: false as const,
      fora: 0,
      grupos: { esperando: [], falhou: [], feito: [] },
      total: 0,
    }
    if (!v || v.ultimaVisita === 0 || agora - v.ultimaVisita < 30 * 60_000) return vazio
    const desde = Math.max(v.ultimaVisita, v.dispensadoEm)
    const itens = caixaDe(c).itens.filter((i) => i.em > desde && i.tipo !== 'direta' && i.tipo !== 'thread')
    const corta = (i: (typeof itens)[number]) => ({
      chave: i.chave,
      tipo: i.tipo,
      titulo: mascaraEmails(i.titulo).slice(0, 120),
      autor: mascaraEmails(i.autor).slice(0, 60),
      em: i.em,
    })
    const grupos = {
      esperando: itens.filter((i) => i.pendente).map(corta),
      falhou: itens.filter((i) => !i.pendente && i.tipo === 'falha').map(corta),
      feito: itens.filter((i) => !i.pendente && i.tipo !== 'falha').map(corta),
    }
    const total = itens.length
    return { mostrar: total > 0, fora: agora - v.ultimaVisita, grupos, total }
  }

  w.get('/summary', (c) => {
    const d = dispositivoDe.safeParse(c.req.query('dispositivo'))
    if (!d.success) throw new RequestError(400, 'Invalid device.')
    return c.json(resumoDe(c, d.data))
  })

  w.post('/summary/visit', async (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const b = await body(c, z.object({ dispositivo: dispositivoDe }))
    db.markVisit(ws.id, p.id, b.dispositivo, { ultimaVisita: Date.now() })
    return c.json({ ok: true })
  })

  w.post('/summary/dismiss', async (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const b = await body(c, z.object({ dispositivo: dispositivoDe }))
    const agora = Date.now()
    const anterior = db.visit(ws.id, p.id, b.dispositivo)?.dispensadoEm ?? 0
    db.markVisit(ws.id, p.id, b.dispositivo, { ultimaVisita: agora, dispensadoEm: agora })
    if (agora - anterior >= 60_000) {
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
