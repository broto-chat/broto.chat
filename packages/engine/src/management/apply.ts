import type { Db } from '@broto/db'
import {
  type Agent,
  appKey,
  BROTO_COLORS,
  type ChangeTarget,
  type Connection,
  type Conversation,
  DEFAULT_ACCESSES,
  type Department,
  describeItem,
  drawBroto,
  englishAccesses,
  type Id,
  type Machine,
  type ManagementChange,
  type ManagementItem,
  type Notice,
  type Participant,
  roleAccesses,
  type TeamMember,
  type TeamRole,
  type Workspace,
} from '@broto/types'
import { next } from '@broto/types/cron'
import { type Author, type ManagementHooks, nameOf, only, routineLimit, whoEnter, wsChannel } from './check'

export function applyItem(
  db: Db,
  ws: Workspace,
  item: ManagementItem,
  author: Author,
  notify: (a: Notice) => void,
  hooks: ManagementHooks = {},
): ManagementChange {
  const register = (
    typeTarget: ChangeTarget,
    targetId: Id,
    nameTarget: string,
    action: ManagementChange['acao'],
    before: Record<string, unknown> | null,
    after: Record<string, unknown>,
  ) =>
    db.registerChange({
      workspaceId: ws.id,
      autorTipo: author.tipo,
      autorId: author.id,
      emNomeDe: author.emNomeDe,
      execucaoId: author.execucaoId ?? null,
      propostaId: author.propostaId ?? null,
      motivo: author.motivo ?? '',
      alvoTipo: typeTarget,
      alvoId: targetId,
      alvoNome: nameTarget,
      acao: action,
      antes: before,
      depois: after,
    })
  const m = applyInDatabase(db, ws, item, author, notify, hooks, register)
  notify({ tipo: 'mudanca', mudanca: m })
  db.register({
    workspaceId: ws.id,
    tipo: `gestao.${item.tipo}`,
    atorTipo: author.tipo,
    atorId: author.id,
    resumo: describeItem(item, nameOf(db)),
    dados: {
      mudancaId: m.id,
      emNomeDe: author.emNomeDe,
      execucaoId: author.execucaoId ?? null,
      propostaId: author.propostaId ?? null,
    },
  })
  return m
}

type Register = (
  typeTarget: ChangeTarget,
  targetId: Id,
  nameTarget: string,
  action: ManagementChange['acao'],
  before: Record<string, unknown> | null,
  after: Record<string, unknown>,
) => ManagementChange

function applyInDatabase(
  db: Db,
  ws: Workspace,
  item: ManagementItem,
  author: Author,
  notify: (a: Notice) => void,
  hooks: ManagementHooks,
  register: Register,
): ManagementChange {
  switch (item.tipo) {
    case 'criar_agente': {
      const d = item.dados
      const main = ws.ajustes.principalId ? db.agent(ws.ajustes.principalId) : null
      const brain = ws.ajustes.cerebroPadrao ?? (d.provedor ? null : main)
      const draw = drawBroto(
        db.agents(ws.id).map((x) => ({ nome: x.nome, cor: x.cor, chapeu: x.chapeu, expressao: x.expressao })),
      )
      const a = db.createAgent(ws.id, {
        nome: d.nome,
        funcao: d.funcao ?? '',
        cor: d.cor && (BROTO_COLORS as readonly string[]).includes(d.cor) ? d.cor : draw.cor,
        chapeu: draw.chapeu,
        expressao: draw.expressao,
        instrucoes: d.instrucoes ?? '',
        provedor: d.provedor ?? brain?.provedor ?? 'demo',
        modelo: d.modelo ?? brain?.modelo ?? 'demo',
        ...(d.esforco ? { esforco: d.esforco } : {}),
        acessos: { ...DEFAULT_ACCESSES, ...roleAccesses(d.funcao ?? '', d.acessos ?? {}) },
        responsavelId: d.responsavelId ?? author.emNomeDe,
        criadoPor: author.emNomeDe,
        setorId:
          d.setorId ??
          (d.setorNome
            ? (db.departments(ws.id).find((x) => x.nome.toLowerCase() === d.setorNome?.toLowerCase())?.id ??
              null)
            : null),
      })
      const rest = only(d, ['autonomia', 'pausado', 'limiteMensal', 'maquinaId'])
      const final = Object.keys(rest).length
        ? (db.updateAgent(a.id, {
            ...(d.autonomia ? { autonomia: { ...a.autonomia, ...d.autonomia } } : {}),
            ...(d.pausado !== undefined ? { pausado: d.pausado } : {}),
            ...(d.limiteMensal !== undefined ? { limiteMensal: d.limiteMensal } : {}),
            ...(d.maquinaId !== undefined ? { maquinaId: d.maquinaId } : {}),
          }) as Agent)
        : a
      notify({ tipo: 'agente', agente: final })
      return register('agente', a.id, a.nome, 'criar', null, d)
    }
    case 'alterar_agente': {
      const a = db.agent(item.agenteId) as Agent
      const d = { ...item.dados } as Record<string, unknown>
      if (
        a.somenteLocal &&
        typeof d.provedor === 'string' &&
        d.provedor !== 'ollama' &&
        d.provedor !== 'demo'
      )
        throw new Error(`${a.nome} is local-only: it cannot switch to the cloud (${d.provedor}).`)
      if (item.dados.acessos) d.acessos = { ...a.acessos, ...englishAccesses(item.dados.acessos) }
      if (item.dados.autonomia) d.autonomia = { ...a.autonomia, ...item.dados.autonomia }
      const before = only(a, Object.keys(d))
      const fresh = db.updateAgent(a.id, d as Partial<Agent>) as Agent
      notify({ tipo: 'agente', agente: fresh })
      return register('agente', a.id, a.nome, 'alterar', before, d)
    }
    case 'alterar_ajustes': {
      const d = { ...item.dados }
      delete (d as Record<string, unknown>).networkExceptions
      if (d.autonomia) d.autonomia = { ...ws.ajustes.autonomia, ...(d.autonomia as object) }
      const before = only(ws.ajustes, Object.keys(d))
      db.updateWorkspace(ws.id, { ajustes: d })
      notify({ tipo: 'workspace' })
      return register('workspace', ws.id, ws.nome, 'alterar', before, d)
    }
    case 'criar_rotina': {
      const d = item.dados
      const r = db.createRoutine({
        workspaceId: ws.id,
        agenteId: item.agenteId,
        nome: d.nome.slice(0, 80),
        quando: d.quando,
        instrucao: d.instrucao.slice(0, 8000),
        conversaId: d.conversaId ?? null,
        limitedTo: routineLimit(db, ws, author.emNomeDe, item.agenteId),
        proximaEm: next(d.quando, Date.now(), ws.ajustes.fuso),
      })
      notify({ tipo: 'rotina', rotina: r })
      return register('rotina', r.id, r.nome, 'criar', null, d)
    }
    case 'convidar_pessoa': {
      const c = db.createInvite({
        workspaceId: ws.id,
        email: item.dados.email,
        cargo: item.dados.cargo,
        criadoPor: author.emNomeDe,
      })
      hooks.convidou?.(c, ws, author.emNomeDe)
      notify({ tipo: 'membros' })
      return register('convite', c.id, c.email, 'criar', null, { email: c.email, cargo: c.cargo })
    }
    case 'alterar_pessoa': {
      const target = db.member(ws.id, item.pessoaId) as TeamMember
      const d = item.dados
      const before = only(target, Object.keys(d))
      changePerson(db, ws.id, target.id, { ...d })
      notify({ tipo: 'membros' })
      return register('pessoa', target.id, target.nome, 'alterar', before, { ...d })
    }
    case 'remover_pessoa': {
      const target = db.member(ws.id, item.pessoaId) as TeamMember
      db.removeMember(ws.id, target.id)
      notify({ tipo: 'membros' })
      const before = only(target, ['nome', 'email', 'cargo', 'cargos', 'setores', 'escopo'])
      return register('pessoa', target.id, target.nome, 'apagar', before, { removida: true })
    }
    case 'criar_cargo': {
      const ct = db.createTeamRole(ws.id, {
        nome: item.dados.nome,
        cor: item.dados.cor ?? 'bleu',
        descricao: item.dados.descricao ?? '',
        permissoes: item.dados.permissoes ?? [],
      })
      notify({ tipo: 'cargoTime', cargo: ct })
      return register('cargo', ct.id, ct.nome, 'criar', null, { ...item.dados })
    }
    case 'alterar_cargo': {
      const ct = db.teamRole(item.cargoId) as TeamRole
      const before = only(ct, Object.keys(item.dados))
      const fresh = db.updateTeamRole(ct.id, item.dados) as TeamRole
      notify({ tipo: 'cargoTime', cargo: fresh })
      notify({ tipo: 'membros' })
      return register('cargo', ct.id, ct.nome, 'alterar', before, { ...item.dados })
    }
    case 'apagar_cargo': {
      const ct = db.teamRole(item.cargoId) as TeamRole
      const members = db
        .members(ws.id)
        .filter((x) => x.cargos.includes(ct.id))
        .map((x) => x.id)
      db.deleteTeamRole(ws.id, ct.id)
      notify({ tipo: 'cargoTime', cargo: ct, removido: true })
      notify({ tipo: 'membros' })
      return register('cargo', ct.id, ct.nome, 'apagar', { cargo: ct, membros: members }, { apagado: true })
    }
    case 'criar_setor': {
      const d = item.dados
      let st = db.createDepartment(ws.id, {
        nome: d.nome,
        cor: d.cor ?? 'ouro',
        responsavelId: d.responsavelId === undefined ? author.emNomeDe : d.responsavelId,
      })
      if (d.substitutoId !== undefined || d.autonomia)
        st = db.updateDepartment(st.id, {
          ...(d.substitutoId !== undefined ? { substitutoId: d.substitutoId } : {}),
          ...(d.autonomia ? { autonomia: { ...st.autonomia, ...d.autonomia } } : {}),
        }) as Department
      notify({ tipo: 'setor', setor: st })
      return register('setor', st.id, st.nome, 'criar', null, { ...d })
    }
    case 'alterar_setor': {
      const st = db.department(item.setorId) as Department
      const d = { ...item.dados } as Record<string, unknown>
      if (item.dados.autonomia) d.autonomia = { ...st.autonomia, ...item.dados.autonomia }
      const before = only(st, Object.keys(d))
      const fresh = db.updateDepartment(st.id, d as Partial<Department>) as Department
      notify({ tipo: 'setor', setor: fresh })
      return register('setor', st.id, st.nome, 'alterar', before, d)
    }
    case 'apagar_setor': {
      const st = db.department(item.setorId) as Department
      const agents = db.agents(ws.id, true).filter((a) => a.setorId === st.id)
      const members = db
        .members(ws.id)
        .filter((x) => x.setores.includes(st.id))
        .map((x) => x.id)
      db.deleteDepartment(st.id)
      for (const a of agents) {
        const x = db.agent(a.id)
        if (x) notify({ tipo: 'agente', agente: x })
      }
      notify({ tipo: 'setor', setor: st, removido: true })
      const before = { setor: st, agentes: agents.map((a) => a.id), membros: members }
      return register('setor', st.id, st.nome, 'apagar', before, { apagado: true })
    }
    case 'criar_canal': {
      const d = item.dados
      const people = d.entram?.some((p) => p.tipo === 'person')
        ? []
        : db.members(ws.id).map((x) => ({ tipo: 'person' as const, id: x.id }))
      const enter = [...people, ...(d.entram ?? [])]
      const conversation = db.createConversation(ws.id, 'channel', d.nome, enter, {
        descricao: d.descricao ?? '',
      })
      notify({ tipo: 'conversa', conversa: conversation })
      return register('canal', conversation.id, conversation.nome, 'criar', null, {
        nome: conversation.nome,
        ...(conversation.descricao ? { descricao: conversation.descricao } : {}),
        entram: enter.map((p) => whoEnter(db, p)),
      })
    }
    case 'alterar_canal': {
      const conversation = wsChannel(db, ws, item.conversaId)
      const d = item.dados
      const alreadyIs = (p: Participant) =>
        db.participants(conversation.id).some((x) => x.tipo === p.tipo && x.id === p.id)
      const enter = (d.entram ?? []).filter((p) => !alreadyIs(p))
      const exit = (d.saem ?? []).filter(alreadyIs)
      const before: Record<string, unknown> = {}
      const after: Record<string, unknown> = {}
      if (d.nome !== undefined && d.nome !== conversation.nome)
        [before.nome, after.nome] = [conversation.nome, d.nome]
      if (d.descricao !== undefined && d.descricao !== conversation.descricao)
        [before.descricao, after.descricao] = [conversation.descricao, d.descricao]
      if (enter.length) {
        after.entram = enter.map((p) => whoEnter(db, p))
        before.saem = after.entram
      }
      if (exit.length) {
        after.saem = exit.map((p) => whoEnter(db, p))
        before.entram = after.saem
      }
      if (!Object.keys(after).length) throw new Error('nothing changes: the channel is already like this')
      db.updateConversation(conversation.id, {
        ...(after.nome ? { nome: String(after.nome) } : {}),
        ...(after.descricao !== undefined ? { descricao: String(after.descricao) } : {}),
      })
      for (const p of enter) db.addParticipant(conversation.id, p)
      for (const p of exit) db.removeParticipant(conversation.id, p)
      notify({ tipo: 'conversa', conversa: db.conversation(conversation.id) as Conversation })
      return register('canal', conversation.id, conversation.nome, 'alterar', before, after)
    }
    case 'apagar_canal': {
      const conversation = wsChannel(db, ws, item.conversaId)
      const before = {
        nome: conversation.nome,
        descricao: conversation.descricao,
        membros: db.participants(conversation.id).map((p) => whoEnter(db, p)),
      }
      db.deleteConversation(conversation.id)
      notify({ tipo: 'conversa', conversa: conversation, removida: true })
      return register('canal', conversation.id, conversation.nome, 'apagar', before, { apagado: true })
    }
    case 'alterar_cofre': {
      const it = db.vaultItem(item.itemId)
      if (!it) throw new Error('vault item not found')
      const before = only(it, Object.keys(item.dados))
      const fresh = db.updateVaultItem(it.id, item.dados)
      if (fresh) notify({ tipo: 'cofre', item: fresh })
      return register('cofre', it.id, it.nome, 'alterar', before, { ...item.dados })
    }
    case 'apagar_cofre': {
      const it = db.vaultItem(item.itemId)
      if (!it) throw new Error('vault item not found')
      db.deleteVaultItem(it.id)
      notify({ tipo: 'cofre', item: it, removido: true })
      const before = only(it, ['tipo', 'nome', 'site', 'usuario', 'descricao', 'agentes'])
      return register('cofre', it.id, it.nome, 'apagar', before, { apagado: true })
    }
    case 'alterar_conexao': {
      const c = db.connection(item.conexaoId) as Connection
      const before = {
        ...('nome' in item.dados ? { nome: c.nome } : {}),
        ...('ligada' in item.dados ? { ligada: c.estado !== 'disconnected' } : {}),
      }
      const fresh = changeConnection(db, c, item.dados, hooks)
      notify({ tipo: 'conexao', conexao: fresh })
      return register('conexao', c.id, c.nome, 'alterar', before, { ...item.dados })
    }
    case 'apagar_conexao': {
      const c = db.connection(item.conexaoId) as Connection
      db.deleteConnection(c.id)
      for (const a of db.agents(ws.id, true)) {
        if (!(appKey(c.id) in a.acessos)) continue
        const { [appKey(c.id)]: _, ...resto } = a.acessos
        const fresh = db.updateAgent(a.id, { acessos: resto })
        if (fresh) notify({ tipo: 'agente', agente: fresh })
      }
      hooks.conexaoApagada?.(c)
      notify({ tipo: 'conexao', conexao: c, removida: true })
      return register('conexao', c.id, c.nome, 'apagar', { nome: c.nome, app: c.app }, { apagada: true })
    }
    case 'alterar_maquina': {
      const mq = db.machine(item.maquinaId) as Machine
      const fresh = db.updateMachine(mq.id, { nome: item.dados.nome }) as Machine
      notify({ tipo: 'maquina', maquina: fresh })
      return register('maquina', mq.id, mq.nome, 'alterar', { nome: mq.nome }, { nome: item.dados.nome })
    }
    case 'apagar_maquina': {
      const mq = db.machine(item.maquinaId) as Machine
      const use = db.agents(ws.id, true).filter((a) => a.maquinaId === mq.id)
      db.deleteMachine(mq.id)
      db.deleteSecret(ws.id, `maquina:${mq.id}`)
      hooks.maquinaApagada?.(mq)
      for (const a of use) {
        const x = db.agent(a.id)
        if (x) notify({ tipo: 'agente', agente: x })
      }
      notify({ tipo: 'maquina', maquina: mq, removida: true })
      const before = { nome: mq.nome, tipo: mq.tipo, agentes: use.map((a) => a.id) }
      return register('maquina', mq.id, mq.nome, 'apagar', before, { apagada: true })
    }
  }
}

export function changePerson(db: Db, wsId: Id, personId: Id, d: Record<string, unknown>) {
  if (typeof d.cargo === 'string') db.changeRole(wsId, personId, d.cargo as TeamMember['cargo'])
  if (Array.isArray(d.cargos)) db.changeMemberRoles(wsId, personId, d.cargos as Id[])
  if ('setores' in d || 'escopo' in d)
    db.changeMemberView(wsId, personId, {
      ...(Array.isArray(d.setores) ? { setores: d.setores as Id[] } : {}),
      ...('escopo' in d ? { escopo: (d.escopo as TeamMember['escopo']) ?? null } : {}),
    })
}

export function changeConnection(
  db: Db,
  c: Connection,
  d: { nome?: string | undefined; ligada?: boolean | undefined },
  hooks: ManagementHooks,
): Connection {
  const fresh = db.updateConnection(c.id, {
    ...(d.nome ? { nome: d.nome } : {}),
    ...(d.ligada === false ? { estado: 'disconnected' as const } : {}),
    ...(d.ligada === true && c.estado === 'disconnected' ? { estado: 'new' as const } : {}),
  }) as Connection
  if (d.ligada !== undefined) hooks.conexaoMudou?.(fresh, d.ligada)
  return fresh
}
