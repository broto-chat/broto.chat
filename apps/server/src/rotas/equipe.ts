import {
  type Agent,
  ALL_PERMISSIONS,
  BROTO_COLORS,
  type Conversation,
  createCycle,
  type Department,
  type Id,
  limitOf,
  manageAgent,
  monthStart,
  PERMISSIONS,
  type Permission,
  PROVIDER_IDS,
  type TeamRole,
  usageSumByPerson,
  type Workspace,
} from '@broto/tipos'
import type { Context } from 'hono'
import { z } from 'zod'
import type { Contexto } from '../http/contexto'
import { esquemaPolitica, validaSomenteLocal } from '../http/esquemas'
import { tr } from '../http/idioma'
import { corpo, doWs, ErroPedido, type Vars } from '../http/pedido'

export function rotas({
  w,
  db,
  avisa,
  precoDe,
  donoDe,
  validaOrganizacao,
  permissoes,
  registraMudancaDaTela,
  exige,
  exigeNoCanal,
}: Contexto) {
  const esquemaSetor = z.object({
    nome: z.string().trim().min(1).max(40),
    cor: z.enum(BROTO_COLORS).default('violet'),
    responsavelId: z.string().nullable().optional(),
    substitutoId: z.string().nullable().optional(),
    supervisorId: z.string().nullable().optional(),
    autonomia: esquemaPolitica.optional(),
  })

  const exigeSetor = (c: Context<{ Variables: Vars }>, s: Department | null) => {
    if (permissoes(c).has('equipe.organizar')) return
    if (s && (s.responsavelId === c.get('pessoa').id || s.substitutoId === c.get('pessoa').id)) return
    exige(c, 'equipe.organizar')
  }

  const aplicaSupervisor = (ws: Workspace, s: Department, antes: Id | null) => {
    for (const a of db.agentes(ws.id)) {
      if (a.setorId !== s.id) continue
      let respondeA = a.respondeA
      if (antes && respondeA === antes) respondeA = null
      if (s.supervisorId && a.id !== s.supervisorId && !createCycle(a.id, s.supervisorId, db.agentes(ws.id)))
        respondeA = s.supervisorId
      if (respondeA !== a.respondeA) {
        const novo = db.atualizaAgente(a.id, { respondeA })
        if (novo) avisa(ws.id, { tipo: 'agente', agente: novo })
      }
    }
  }

  w.post('/departments', async (c) => {
    const ws = c.get('workspace')
    exige(c, 'equipe.organizar')
    const b = await corpo(c, esquemaSetor.extend({ agentes: z.array(z.string()).max(500).default([]) }))
    if (db.setores(ws.id).some((s) => s.nome.toLowerCase() === b.nome.toLowerCase()))
      throw new ErroPedido(409, 'The department {name} already exists.', { name: b.nome })
    const s = db.criaSetor(ws.id, {
      nome: b.nome,
      cor: b.cor,
      responsavelId: b.responsavelId ?? c.get('pessoa').id,
    })
    registraMudancaDaTela(c, {
      alvoTipo: 'setor',
      alvoId: s.id,
      alvoNome: s.nome,
      acao: 'criar',
      antes: null,
      depois: { nome: s.nome, cor: s.cor },
    })
    for (const id of b.agentes) {
      const a = db.agente(id)
      if (a?.workspaceId !== ws.id) continue
      const novo = db.atualizaAgente(a.id, { setorId: s.id })
      if (novo) avisa(ws.id, { tipo: 'agente', agente: novo })
    }
    db.registra({
      workspaceId: ws.id,
      tipo: 'setor.criado',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Created the department ${s.nome}`,
      dados: { setorId: s.id },
    })
    avisa(ws.id, { tipo: 'setor', setor: s })
    return c.json(s, 201)
  })

  w.patch('/departments/:id', async (c) => {
    const ws = c.get('workspace')
    const s = doWs(db.setor(c.req.param('id')), ws)
    exigeSetor(c, s)
    const b = await corpo(c, esquemaSetor.partial())
    if (b.autonomia) exige(c, 'autonomia.gerenciar')
    if (
      b.nome &&
      b.nome.toLowerCase() !== s.nome.toLowerCase() &&
      db.setores(ws.id).some((x) => x.nome.toLowerCase() === b.nome?.toLowerCase())
    )
      throw new ErroPedido(409, 'The department {name} already exists.', { name: b.nome })
    for (const k of ['responsavelId', 'substitutoId'] as const) {
      const id = b[k]
      if (id && !db.membro(ws.id, id)) throw new ErroPedido(400, 'That person is not on the team.')
    }
    if (b.supervisorId) doWs(db.agente(b.supervisorId), ws)
    const novo = db.atualizaSetor(s.id, b) as Department
    registraMudancaDaTela(c, {
      alvoTipo: 'setor',
      alvoId: s.id,
      alvoNome: s.nome,
      acao: 'alterar',
      antes: Object.fromEntries(Object.keys(b).map((k) => [k, s[k as keyof typeof b]])),
      depois: { ...b },
    })
    if (b.supervisorId !== undefined && b.supervisorId !== s.supervisorId)
      aplicaSupervisor(ws, novo, s.supervisorId)
    db.registra({
      workspaceId: ws.id,
      tipo: 'setor.alterado',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Changed ${Object.keys(b).join(', ')} of the department ${novo.nome}`,
      dados: { setorId: s.id, antes: s },
    })
    avisa(ws.id, { tipo: 'setor', setor: novo })
    return c.json(novo)
  })

  w.post('/departments/order', async (c) => {
    const ws = c.get('workspace')
    exige(c, 'equipe.organizar')
    const b = await corpo(c, z.object({ ids: z.array(z.string()).max(200) }))
    b.ids.forEach((id, i) => {
      const s = db.setor(id)
      if (s?.workspaceId !== ws.id) return
      const novo = db.atualizaSetor(id, { ordem: i })
      if (novo) avisa(ws.id, { tipo: 'setor', setor: novo })
    })
    return c.json(db.setores(ws.id))
  })

  w.delete('/departments/:id', (c) => {
    const ws = c.get('workspace')
    const s = doWs(db.setor(c.req.param('id')), ws)
    exige(c, 'equipe.organizar')
    const dele = db.agentes(ws.id).filter((a) => a.setorId === s.id)
    const membrosDele = db
      .membros(ws.id)
      .filter((x) => x.setores.includes(s.id))
      .map((x) => x.id)
    db.apagaSetor(s.id)
    registraMudancaDaTela(c, {
      alvoTipo: 'setor',
      alvoId: s.id,
      alvoNome: s.nome,
      acao: 'apagar',
      antes: { setor: s, agentes: dele.map((a) => a.id), membros: membrosDele },
      depois: { apagado: true },
    })
    for (const a of dele) {
      const novo = db.agente(a.id)
      if (novo) avisa(ws.id, { tipo: 'agente', agente: novo })
    }
    db.registra({
      workspaceId: ws.id,
      tipo: 'setor.apagado',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Deleted the department ${s.nome}`,
      dados: { setor: s, agentes: dele.map((a) => a.id) },
    })
    avisa(ws.id, { tipo: 'setor', setor: s, removido: true })
    return c.json({ ok: true })
  })

  w.post('/agents/batch', async (c) => {
    const ws = c.get('workspace')
    const b = await corpo(
      c,
      z.object({
        itens: z
          .array(
            z.object({
              id: z.string(),
              setorId: z.string().nullable().optional(),
              responsavelId: z.string().nullable().optional(),
              respondeA: z.string().nullable().optional(),
              provedor: z.enum(PROVIDER_IDS).optional(),
              modelo: z.string().trim().min(1).max(120).optional(),
              pausado: z.boolean().optional(),
            }),
          )
          .min(1)
          .max(500),
      }),
    )
    const feitos: Agent[] = []
    const recusados: { id: Id; nome: string; motivo: string }[] = []
    const perms = permissoes(c)
    for (const { id, ...m } of b.itens) {
      const a = db.agente(id)
      if (a?.workspaceId !== ws.id) continue
      if (!manageAgent(c.get('pessoa').id, a, perms)) {
        recusados.push({ id, nome: a.nome, motivo: tr(c, 'only whoever manages it can change this') })
        continue
      }
      try {
        validaOrganizacao(ws, a, m)
        if (a.somenteLocal) validaSomenteLocal(m.provedor ?? a.provedor, a.reserva)
      } catch (e) {
        recusados.push({ id, nome: a.nome, motivo: (e as Error).message })
        continue
      }
      const novo = db.atualizaAgente(a.id, m) as Agent
      feitos.push(novo)
      avisa(ws.id, { tipo: 'agente', agente: novo })
    }
    if (feitos.length)
      db.registra({
        workspaceId: ws.id,
        tipo: 'agente.lote',
        atorTipo: 'person',
        atorId: c.get('pessoa').id,
        resumo: `Changed ${feitos.length === 1 ? feitos[0]?.nome : `${feitos.length} agents`} in bulk`,
        dados: {
          agentes: feitos.map((a) => a.id),
          campos: [...new Set(b.itens.flatMap((i) => Object.keys(i)))],
        },
      })
    return c.json({ feitos, recusados })
  })

  const esquemaCargo = z.object({
    nome: z.string().trim().min(1).max(40),
    cor: z.enum(BROTO_COLORS).default('bleu'),
    descricao: z.string().max(200).default(''),
    permissoes: z.array(z.enum(ALL_PERMISSIONS as [Permission, ...Permission[]])).default([]),
  })
  const exigeDarPermissoes = (
    c: Context<{ Variables: Vars }>,
    novas: Permission[],
    antes: Permission[] = [],
  ) => {
    const meus = permissoes(c)
    const falta = novas.filter((p) => !antes.includes(p) && !meus.has(p))
    if (falta.length) {
      const nomes = falta.map((p) => PERMISSIONS.find((x) => x.id === p)?.titulo.toLowerCase()).join(', ')
      throw new ErroPedido(403, 'You cannot grant what you do not have: {permissions}.', {
        permissions: nomes,
      })
    }
  }

  w.post('/roles', async (c) => {
    const ws = c.get('workspace')
    exige(c, 'cargos.gerenciar')
    const b = await corpo(c, esquemaCargo)
    if (
      ['dono', 'owner', 'admin', 'membro', 'member', 'todos'].includes(b.nome.toLowerCase()) ||
      db.cargosTime(ws.id).some((x) => x.nome.toLowerCase() === b.nome.toLowerCase())
    )
      throw new ErroPedido(409, 'The role {name} already exists.', { name: b.nome })
    exigeDarPermissoes(c, b.permissoes)
    const ct = db.criaCargoTime(ws.id, b)
    registraMudancaDaTela(c, {
      alvoTipo: 'cargo',
      alvoId: ct.id,
      alvoNome: ct.nome,
      acao: 'criar',
      antes: null,
      depois: { ...b },
    })
    db.registra({
      workspaceId: ws.id,
      tipo: 'cargo.criado',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Created the role ${ct.nome}`,
      dados: { cargoId: ct.id },
    })
    avisa(ws.id, { tipo: 'cargoTime', cargo: ct })
    return c.json(ct, 201)
  })

  w.patch('/roles/:id', async (c) => {
    const ws = c.get('workspace')
    const ct = doWs(db.cargoTime(c.req.param('id')), ws)
    exige(c, 'cargos.gerenciar')
    const b = await corpo(c, esquemaCargo.partial())
    if (
      b.nome &&
      b.nome.toLowerCase() !== ct.nome.toLowerCase() &&
      db.cargosTime(ws.id).some((x) => x.nome.toLowerCase() === b.nome?.toLowerCase())
    )
      throw new ErroPedido(409, 'The role {name} already exists.', { name: b.nome })
    if (b.permissoes) exigeDarPermissoes(c, b.permissoes, ct.permissoes)
    const novo = db.atualizaCargoTime(ct.id, b) as TeamRole
    registraMudancaDaTela(c, {
      alvoTipo: 'cargo',
      alvoId: ct.id,
      alvoNome: ct.nome,
      acao: 'alterar',
      antes: Object.fromEntries(Object.keys(b).map((k) => [k, ct[k as keyof typeof b]])),
      depois: { ...b },
    })
    db.registra({
      workspaceId: ws.id,
      tipo: 'cargo.alterado',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Changed the role ${novo.nome}`,
      dados: { cargoId: ct.id, antes: ct },
    })
    avisa(ws.id, { tipo: 'cargoTime', cargo: novo })
    return c.json(novo)
  })

  w.delete('/roles/:id', (c) => {
    const ws = c.get('workspace')
    const ct = doWs(db.cargoTime(c.req.param('id')), ws)
    exige(c, 'cargos.gerenciar')
    const tinham = db
      .membros(ws.id)
      .filter((x) => x.cargos.includes(ct.id))
      .map((x) => x.id)
    db.apagaCargoTime(ws.id, ct.id)
    registraMudancaDaTela(c, {
      alvoTipo: 'cargo',
      alvoId: ct.id,
      alvoNome: ct.nome,
      acao: 'apagar',
      antes: { cargo: ct, membros: tinham },
      depois: { apagado: true },
    })
    db.registra({
      workspaceId: ws.id,
      tipo: 'cargo.apagado',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Deleted the role ${ct.nome}`,
      dados: { cargo: ct },
    })
    avisa(ws.id, { tipo: 'cargoTime', cargo: ct, removido: true })
    avisa(ws.id, { tipo: 'membros' })
    return c.json({ ok: true })
  })

  w.get('/team/map', (c) => {
    const ws = c.get('workspace')
    const canais = db
      .conversasDe(ws.id, c.get('pessoa').id)
      .filter((x) => x.tipo === 'channel')
      .map((x) => ({
        id: x.id,
        nome: x.nome,
        agentes: db
          .participantes(x.id)
          .filter((p) => p.tipo === 'agent')
          .map((p) => p.id),
      }))
    const ajudas = new Map<string, { de: Id; para: Id; vezes: number }>()
    for (const e of db.eventos(ws.id, 500, { tipo: 'agente.chamou', desde: Date.now() - 86_400_000 })) {
      const de = e.atorId
      const para = typeof e.dados.para === 'string' ? e.dados.para : null
      if (!de || !para) continue
      const k = `${de}>${para}`
      const atual = ajudas.get(k) ?? { de, para, vezes: 0 }
      atual.vezes++
      ajudas.set(k, atual)
    }
    return c.json({ canais, ajudas: [...ajudas.values()] })
  })

  w.post('/team/map/move', async (c) => {
    const ws = c.get('workspace')
    const b = await corpo(
      c,
      z.object({
        agenteId: z.string(),
        de: z.string().nullable().default(null),
        para: z.string().nullable(),
      }),
    )
    const a = doWs(db.agente(b.agenteId), ws)
    const perms = permissoes(c)
    if (!manageAgent(c.get('pessoa').id, a, perms) && !perms.has('canais.gerenciar'))
      throw new ErroPedido(403, 'Only whoever manages {agent} can change its channels.', { agent: a.nome })
    const de = b.de ? doWs(db.conversa(b.de), ws) : null
    const para = b.para ? doWs(db.conversa(b.para), ws) : null
    if (para) {
      exigeNoCanal(c, para, 'chamar')
      db.adicionaParticipante(para.id, { tipo: 'agent', id: a.id })
    }
    if (de && de.id !== para?.id) db.removeParticipante(de.id, { tipo: 'agent', id: a.id })
    db.registra({
      workspaceId: ws.id,
      tipo: 'agente.canal',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: para
        ? de
          ? `Levou ${a.nome} de #${de.nome} para #${para.nome}`
          : `Colocou ${a.nome} em #${para.nome}`
        : `Tirou ${a.nome} de #${de?.nome ?? '?'}`,
      dados: { agenteId: a.id, de: de?.id ?? null, para: para?.id ?? null },
    })
    for (const x of [de, para])
      if (x) avisa(ws.id, { tipo: 'conversa', conversa: db.conversa(x.id) as Conversation })
    return c.json({ ok: true })
  })

  w.get('/team/usage', (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const dias = Number(c.req.query('dias') ?? 0)
    const desde = dias > 0 ? Date.now() - Math.min(365, dias) * 86_400_000 : monthStart()
    const todos = permissoes(c).has('custos.ver')
    const membros = db.membros(ws.id)
    const agentes = db.agentes(ws.id, true)
    const somados = usageSumByPerson(db.execucoesDesde(ws.id, desde), precoDe(ws), donoDe)
    const mesAtual = usageSumByPerson(db.execucoesDesde(ws.id, monthStart()), precoDe(ws), donoDe)
    const pessoas = membros
      .filter((m) => todos || m.id === p.id)
      .map((m) => {
        const u = somados.find((x) => x.pessoaId === m.id)
        const lim = limitOf(m, ws.ajustes.limites)
        return {
          pessoaId: m.id,
          pedidos: u?.pedidos ?? 0,
          gasto: u?.gasto ?? 0,
          gastoMes: mesAtual.find((x) => x.pessoaId === m.id)?.gasto ?? 0,
          agentes: u?.agentes.slice(0, 5) ?? [],
          limite: lim.valor,
          origem: lim.origem,
          cuidaDe: agentes.filter((a) => !a.arquivado && a.responsavelId === m.id).map((a) => a.id),
          criou: agentes.filter((a) => a.criadoPor === m.id).length,
        }
      })
    const agora = db
      .execucoes(ws.id, { estados: ['running', 'waiting', 'queued'], limite: 50 })
      .filter((e) => todos || e.pessoaId === p.id)
      .map((e) => ({
        id: e.id,
        agenteId: e.agenteId,
        pessoaId: e.pessoaId,
        titulo: e.titulo,
        estado: e.estado,
        conversaId: e.conversaId,
        desde: e.criadoEm,
      }))
    return c.json({ desde, todos, pessoas, agora })
  })
}
