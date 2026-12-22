import { VERSAO } from '@broto/config'
import { lerLaco } from '@broto/motor'
import {
  destinoDoPedido,
  type Execucao,
  type Id,
  montaCaixa,
  montaLaco,
  montaOperacao,
  montaPrsDoPainel,
  permissoesDe,
  podeAprovar,
  type RespostaLaco,
  type Workspace,
} from '@broto/tipos'
import type { Context } from 'hono'
import { z } from 'zod'
import type { Contexto } from '../http/contexto'
import { comDescricao } from '../http/esquemas'
import { idiomaDoPedido, tr } from '../http/idioma'
import { corpo, ErroPedido, type Vars } from '../http/pedido'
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
}: Contexto) {
  const pedidosDe = (ws: Workspace, pessoaId: Id) => {
    const perms = permissoesDe(contextoDe(ws, pessoaId))
    const setores = db.setores(ws.id)
    return db.aprovacoes(ws.id, 'pendente').filter((ap) => {
      const a = db.agente(ap.agenteId)
      if (!a) return perms.has('agentes.aprovar')
      if (!destinoDoPedido(a, setores)) return perms.has('agentes.aprovar')
      return podeAprovar(pessoaId, a, setores, new Set())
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
        db.execucoes(ws.id, { estados: ['rodando', 'na_fila', 'esperando'] }),
        (e) => e.agenteId,
      ).map(l.execucao),
      entregas: db.entregas(ws.id, 100).filter(entregasPara(c)).slice(0, 6),
      rotinas: db
        .rotinas(ws.id)
        .filter(
          (r) =>
            (r.proximaEm && r.proximaEm < inicioDoDia + 86_400_000) ||
            (r.ultimaEm && r.ultimaEm >= inicioDoDia),
        )
        .map(comDescricao),
    })
  })

  const propostasDe = (ws: Workspace, pessoaId: Id) => {
    const perms = permissoesDe(contextoDe(ws, pessoaId))
    const gere = perms.has('agentes.editar') || perms.has('workspace.ajustes')
    return db
      .propostas(ws.id, 'aberta')
      .filter((x) => gere || (x.execucaoId && db.execucao(x.execucaoId)?.pessoaId === pessoaId))
  }

  const saudeDe = (c: Context<{ Variables: Vars }>, ws: Workspace) =>
    montaSaude(
      {
        versao: VERSAO,
        canal: cfg.CANAL,
        publicUrl: cfg.PUBLIC_URL,
        versaoRegistrada: db.estadoServidor<EstadoVersao>('versao')?.valor ?? null,
        copia: db.estadoServidor<UltimaCopia>('copia')?.valor ?? null,
        disco: disco?.(cfg.DATA_DIR) ?? null,
        maquinas: db.maquinas(ws.id),
        agora: Date.now(),
      },
      idiomaDoPedido(c),
    )

  const caixaDe = (c: Context<{ Variables: Vars }>) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const estado = db.estadoCaixa(ws.id, p.id)
    const desde = Date.now() - 14 * 86_400_000
    const conversas = db.conversasDe(ws.id, p.id)
    const minhas = new Set(conversas.map((x) => x.id))
    const itens = montaCaixa({
      pessoa: p,
      agentes: db.agentes(ws.id, true),
      conversas,
      pessoas: db.membros(ws.id),
      aprovacoes: pedidosDe(ws, p.id),
      mensagens: db.mensagensComMencao(ws.id, desde).filter((m) => minhas.has(m.conversaId)),
      perguntas: db.mensagensComEscolhaAberta(ws.id, desde).filter((m) => minhas.has(m.conversaId)),
      enquetes: db.mensagensComEnqueteAberta().filter((m) => minhas.has(m.conversaId)),
      threads: db.respostasNasThreadsDa(ws.id, p.id, desde).filter((m) => minhas.has(m.conversaId)),
      execucoes: doEscopo(
        c,
        db
          .execucoes(ws.id, { estados: ['falhou'], limite: 30 })
          .filter((e) => !e.conversaId || minhas.has(e.conversaId)),
        (e) => e.agenteId,
      ),
      entregas: db.entregas(ws.id, 40).filter(entregasPara(c)),
      tarefas: doEscopo(c, db.tarefas(ws.id), (t) => t.agenteId),
      paginas: notasDoEscopo(c, db.paginas(ws.id)),
      propostas: propostasDe(ws, p.id),
      verificacoesParadas: db
        .pedidosRecentes(ws.id, desde)
        .filter((x) => x.pessoaId === p.id || permissoesDe(contextoDe(ws, p.id)).has('workspace.ajustes')),
      avisosServidor: permissoesDe(contextoDe(ws, p.id)).has('workspace.ajustes')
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
    const minhas = new Set(db.conversasDe(ws.id, p.id).map((x) => x.id))
    const agora = Date.now()
    const vista = (e: Execucao) =>
      e.conversaId && !minhas.has(e.conversaId) ? { ...e, titulo: "Other people's conversation" } : e
    const painel = montaOperacao({
      capacidade: motor.capacidade,
      agentes: db.agentes(ws.id, true),
      ativas: db.execucoes(ws.id, { estados: ['na_fila', 'rodando', 'esperando'], limite: 500 }).map(vista),
      terminadas: db
        .execucoes(ws.id, { estados: ['pronta', 'falhou', 'parada'], limite: 2000 })
        .filter((e) => e.atualizadoEm >= agora - 86_400_000)
        .map(vista),
      verificacoes: db.eventos(ws.id, 1000, { tipo: 'contrato.verificado', desde: agora - 30 * 86_400_000 }),
      prs: montaPrsDoPainel({
        vereditos: db.vereditosRecentes(ws.id, agora - 7 * 86_400_000),
        pedidos: db.pedidosRecentes(ws.id, agora - 7 * 86_400_000),
        autoria: db.autoriaRecente(ws.id, agora - 7 * 86_400_000),
        agentes: db.agentes(ws.id, true),
        agora,
      }),
    })
    return c.json(painel)
  })

  const cacheLaco = new Map<string, { em: number; r: RespostaLaco }>()
  w.get('/operation/loop', async (c) => {
    const ws = c.get('workspace')
    const repo = c.req.query('repo') ?? ''
    const agora = Date.now()
    const eventos = db.eventos(ws.id, 1000, { tipo: 'contrato.verificado', desde: agora - 30 * 86_400_000 })
    const doRepo = eventos.filter((e) => e.dados.repositorio === repo)
    if (!doRepo.length) return c.json({ erro: tr(c, 'project without checks on this team') }, 404)
    const chave = `${ws.id}:${repo}`
    const guardado = cacheLaco.get(chave)
    if (guardado && agora - guardado.em < 5 * 60_000) return c.json(guardado.r)
    const token = await apps.tokenGithubDoTime(ws.id).catch(() => null)
    let r: RespostaLaco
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
            laco: montaLaco({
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
    db.mudaCaixa(ws.id, p.id, { vistaEm: Date.now() })
    return c.json(caixaDe(c))
  })

  w.post('/inbox/archive', async (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const b = await corpo(c, z.object({ chaves: z.array(z.string().max(200)).max(200) }))
    const atual = db.estadoCaixa(ws.id, p.id).arquivadas
    db.mudaCaixa(ws.id, p.id, { arquivadas: [...new Set([...atual, ...b.chaves])] })
    return c.json(caixaDe(c))
  })

  const dispositivoDe = z.string().regex(/^[\w-]{8,64}$/)
  const mascaraEmails = (t: string) =>
    t.replace(/([^\s@<>()]{1})[^\s@<>()]*@([^\s@<>()]+)/g, (_m, a: string, d: string) => `${a}***@${d}`)

  const resumoDe = (c: Context<{ Variables: Vars }>, dispositivo: string) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const v = db.visita(ws.id, p.id, dispositivo)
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
    if (!d.success) throw new ErroPedido(400, 'Invalid device.')
    return c.json(resumoDe(c, d.data))
  })

  w.post('/summary/visit', async (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const b = await corpo(c, z.object({ dispositivo: dispositivoDe }))
    db.marcaVisita(ws.id, p.id, b.dispositivo, { ultimaVisita: Date.now() })
    return c.json({ ok: true })
  })

  w.post('/summary/dismiss', async (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const b = await corpo(c, z.object({ dispositivo: dispositivoDe }))
    const agora = Date.now()
    const anterior = db.visita(ws.id, p.id, b.dispositivo)?.dispensadoEm ?? 0
    db.marcaVisita(ws.id, p.id, b.dispositivo, { ultimaVisita: agora, dispensadoEm: agora })
    if (agora - anterior >= 60_000) {
      db.registra({
        workspaceId: ws.id,
        tipo: 'resumo.dispensado',
        atorTipo: 'pessoa',
        atorId: p.id,
        resumo: 'Dismissed the catch-up summary',
        dados: {},
      })
    }
    return c.json({ ok: true })
  })
}
