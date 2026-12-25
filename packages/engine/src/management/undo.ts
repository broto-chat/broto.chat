import type { Db } from '@broto/db'
import {
  type Agent,
  type ChangeTarget,
  type Conversation,
  changeSummary,
  type Department,
  dateTimeInTimezone,
  editsManagerPrompt,
  type Id,
  type Machine,
  type ManagementChange,
  type Notice,
  type Participant,
  type Permission,
  raisesManagement,
  type TeamMember,
  type TeamRole,
  type Workspace,
} from '@broto/types'
import { coreTranslator } from '../catalogs/core'
import { changeConnection, changePerson } from './apply'
import { type ManagementHooks, only, personPermissions } from './check'

export function permissionForUndo(m: ManagementChange): Permission {
  const by: Record<ChangeTarget, Permission> = {
    workspace: 'workspace.ajustes',
    rotina: 'rotinas.criar',
    agente: m.acao === 'criar' ? 'agentes.criar' : 'agentes.editar',
    pessoa: 'pessoas.gerenciar',
    convite: 'pessoas.convidar',
    cargo: 'cargos.gerenciar',
    setor: 'equipe.organizar',
    cofre: 'cofre.gerenciar',
    conexao: 'apps.conectar',
    maquina: 'maquinas.gerenciar',
    canal: m.acao === 'criar' ? 'canais.criar' : 'canais.gerenciar',
  }
  return by[m.alvoTipo]
}

export function checkUndo(db: Db, ws: Workspace, m: ManagementChange, personId: Id) {
  const permissions = personPermissions(db, ws, personId)
  const giveOnly = (fresh: Permission[]) => {
    const miss = fresh.filter((p) => !permissions.has(p))
    if (miss.length) throw new Error(`you cannot grant what you do not have (${miss.join(', ')})`)
  }
  const before = (m.antes ?? {}) as Record<string, unknown>
  if (m.alvoTipo === 'cargo') {
    const p = (before.permissoes ?? (before.cargo as TeamRole | undefined)?.permissoes) as
      | Permission[]
      | undefined
    if (p) giveOnly(p)
  }
  const agent = m.alvoTipo === 'agente' ? db.agent(m.alvoId) : null
  const accesses = before.acessos as Agent['acessos'] | undefined
  const mainId = ws.ajustes.principalId ?? null
  if (
    agent &&
    ((accesses && raisesManagement(agent, accesses, mainId)) || editsManagerPrompt(agent, before, mainId))
  )
    giveOnly(['workspace.ajustes'])
  if (m.alvoTipo === 'pessoa') {
    if (typeof before.cargo === 'string' && db.role(ws.id, personId) !== 'owner')
      throw new Error("only an owner changes people's roles")
    for (const id of (before.cargos as Id[] | undefined) ?? []) giveOnly(db.teamRole(id)?.permissoes ?? [])
  }
}

export function undo(
  db: Db,
  changeId: Id,
  personId: Id,
  notify: (a: Notice) => void,
  hooks: ManagementHooks = {},
): ManagementChange {
  const m = db.change(changeId)
  if (!m) throw new Error('change not found')
  if (m.desfeitaEm) throw new Error('this change was already undone')
  if (m.acao === 'desfazer') throw new Error('to go back, undo the original change again through the screen')
  const ws = db.workspace(m.workspaceId) as Workspace
  const language = db.person(personId)?.idioma
  const after = db
    .changes(ws.id, { alvoId: m.alvoId, limite: 200 })
    .filter((x) => x.criadoEm > m.criadoEm && !x.desfeitaEm && x.acao !== 'desfazer')
  const touched = after.find((x) => x.acao === 'apagar' || Object.keys(x.depois).some((k) => k in m.depois))
  if (touched) throw new Error('this changed again afterwards; undo the newer change first')
  const register = (
    before: Record<string, unknown> | null,
    dep: Record<string, unknown>,
    targetId = m.alvoId,
  ) =>
    db.registerChange({
      workspaceId: ws.id,
      alvoTipo: m.alvoTipo,
      alvoId: targetId,
      alvoNome: m.alvoNome,
      acao: 'desfazer',
      autorTipo: 'person',
      autorId: personId,
      emNomeDe: personId,
      execucaoId: null,
      propostaId: null,
      motivo: coreTranslator(language).t('gestao.desfezMotivo', {
        quando: dateTimeInTimezone(m.criadoEm, ws.ajustes.fuso),
      }),
      antes: before,
      depois: dep,
    })
  const before = (m.antes ?? {}) as Record<string, unknown>
  const currentOf = (o: object | null) => only(o ?? {}, Object.keys(before))
  let rollback: ManagementChange
  switch (m.alvoTipo) {
    case 'agente': {
      const a = db.agent(m.alvoId)
      if (!a) throw new Error('the agent no longer exists')
      if (m.acao === 'criar') {
        const x = db.updateAgent(a.id, { arquivado: true, estado: 'sleeping' }) as Agent
        rollback = register({ arquivado: false }, { arquivado: true })
        notify({ tipo: 'agente', agente: x })
      } else {
        const current = currentOf(a)
        const x = db.updateAgent(a.id, before as Partial<Agent>) as Agent
        rollback = register(current, before)
        notify({ tipo: 'agente', agente: x })
      }
      break
    }
    case 'workspace': {
      const current = currentOf(ws.ajustes)
      db.updateWorkspace(ws.id, { ajustes: before })
      notify({ tipo: 'workspace' })
      rollback = register(current, before)
      break
    }
    case 'rotina':
      if (db.routine(m.alvoId))
        for (const run of db.deleteRoutine(m.alvoId)) notify({ tipo: 'execucao', execucao: run })
      rollback = register(m.depois, { apagada: true })
      break
    case 'convite': {
      if (!db.invites(ws.id).some((c) => c.id === m.alvoId))
        throw new Error(
          'the invitation was already accepted or canceled; if so, remove the person from the team',
        )
      db.deleteInvite(ws.id, m.alvoId)
      notify({ tipo: 'membros' })
      rollback = register(m.depois, { cancelado: true })
      break
    }
    case 'pessoa': {
      if (m.acao === 'apagar') {
        if (!db.person(m.alvoId)) throw new Error('that person no longer exists')
        if (db.member(ws.id, m.alvoId)) throw new Error('that person already came back to the team')
        db.addMember(ws.id, m.alvoId, (before.cargo as TeamMember['cargo']) ?? 'member')
        const roles = new Set(db.teamRoles(ws.id).map((c) => c.id))
        const departments = new Set(db.departments(ws.id).map((s) => s.id))
        changePerson(db, ws.id, m.alvoId, {
          cargos: ((before.cargos as Id[]) ?? []).filter((id) => roles.has(id)),
          setores: ((before.setores as Id[]) ?? []).filter((id) => departments.has(id)),
          escopo: before.escopo ?? null,
        })
        rollback = register({ removida: true }, { voltou: true })
      } else {
        const target = db.member(ws.id, m.alvoId)
        if (!target) throw new Error('that person is no longer on the team')
        const current = currentOf(target)
        changePerson(db, ws.id, target.id, before)
        rollback = register(current, before)
      }
      notify({ tipo: 'membros' })
      break
    }
    case 'cargo': {
      if (m.acao === 'criar') {
        const ct = db.teamRole(m.alvoId)
        if (ct) db.deleteTeamRole(ws.id, ct.id)
        if (ct) notify({ tipo: 'cargoTime', cargo: ct, removido: true })
        rollback = register(m.depois, { apagado: true })
      } else if (m.acao === 'apagar') {
        const old = before.cargo as TeamRole
        if (db.teamRoles(ws.id).some((c) => c.nome.toLowerCase() === old.nome.toLowerCase()))
          throw new Error(`another role ${old.nome} already exists`)
        const ct = db.createTeamRole(ws.id, old)
        for (const id of (before.membros as Id[]) ?? []) {
          const x = db.member(ws.id, id)
          if (x) db.changeMemberRoles(ws.id, id, [...x.cargos, ct.id])
        }
        notify({ tipo: 'cargoTime', cargo: ct })
        rollback = register({ apagado: true }, { voltou: true, novoId: ct.id }, ct.id)
      } else {
        const ct = db.teamRole(m.alvoId)
        if (!ct) throw new Error('the role no longer exists')
        const current = currentOf(ct)
        const x = db.updateTeamRole(ct.id, before) as TeamRole
        notify({ tipo: 'cargoTime', cargo: x })
        rollback = register(current, before)
      }
      notify({ tipo: 'membros' })
      break
    }
    case 'setor': {
      if (m.acao === 'criar') {
        const st = db.department(m.alvoId)
        if (st) {
          for (const a of db.agents(ws.id, true).filter((x) => x.setorId === st.id)) {
            db.updateAgent(a.id, { setorId: null })
          }
          db.deleteDepartment(st.id)
          notify({ tipo: 'setor', setor: st, removido: true })
        }
        rollback = register(m.depois, { apagado: true })
      } else if (m.acao === 'apagar') {
        const old = before.setor as Department
        if (db.departments(ws.id).some((s) => s.nome.toLowerCase() === old.nome.toLowerCase()))
          throw new Error(`another sector ${old.nome} already exists`)
        const fresh = db.createDepartment(ws.id, {
          nome: old.nome,
          cor: old.cor,
          responsavelId: old.responsavelId,
        })
        const st = db.updateDepartment(fresh.id, {
          substitutoId: old.substitutoId,
          supervisorId: old.supervisorId,
          autonomia: old.autonomia,
        }) as Department
        for (const id of (before.agentes as Id[]) ?? []) {
          const a = db.agent(id)
          if (a && !a.setorId) {
            const x = db.updateAgent(id, { setorId: st.id })
            if (x) notify({ tipo: 'agente', agente: x })
          }
        }
        for (const id of (before.membros as Id[]) ?? []) {
          const x = db.member(ws.id, id)
          if (x) db.changeMemberView(ws.id, id, { setores: [...x.setores, st.id] })
        }
        notify({ tipo: 'setor', setor: st })
        notify({ tipo: 'membros' })
        rollback = register({ apagado: true }, { voltou: true, novoId: st.id }, st.id)
      } else {
        const st = db.department(m.alvoId)
        if (!st) throw new Error('the sector no longer exists')
        const current = currentOf(st)
        const x = db.updateDepartment(st.id, before as Partial<Department>) as Department
        notify({ tipo: 'setor', setor: x })
        rollback = register(current, before)
      }
      break
    }
    case 'canal': {
      if (m.acao === 'apagar') throw new Error('a deleted channel does not come back, nor do its messages')
      const conversation = db.conversation(m.alvoId)
      if (!conversation) throw new Error('the channel no longer exists')
      if (m.acao === 'criar') {
        if (db.messages(conversation.id).length)
          throw new Error('the channel already has messages; deleting is up to a person, through the screen')
        db.deleteConversation(conversation.id)
        notify({ tipo: 'conversa', conversa: conversation, removida: true })
        rollback = register(m.depois, { apagado: true })
        break
      }
      const current = only(
        conversation,
        Object.keys(before).filter((k) => k === 'nome' || k === 'descricao'),
      )
      const who = (names: unknown): Participant[] =>
        ((names as string[]) ?? []).flatMap<Participant>((n) => {
          const agentEntry = n.startsWith('@') ? db.agentByName(ws.id, n.slice(1)) : null
          const pe = n.startsWith('@') ? null : db.members(ws.id).find((x) => x.nome === n)
          return agentEntry
            ? [{ tipo: 'agent' as const, id: agentEntry.id }]
            : pe
              ? [{ tipo: 'person' as const, id: pe.id }]
              : []
        })
      db.updateConversation(conversation.id, {
        ...(typeof before.nome === 'string' ? { nome: before.nome } : {}),
        ...(typeof before.descricao === 'string' ? { descricao: before.descricao } : {}),
      })
      for (const p of who(before.entram)) db.addParticipant(conversation.id, p)
      for (const p of who(before.saem)) db.removeParticipant(conversation.id, p)
      notify({ tipo: 'conversa', conversa: db.conversation(conversation.id) as Conversation })
      rollback = register(
        {
          ...current,
          ...(m.depois.entram ? { saem: m.depois.entram } : {}),
          ...(m.depois.saem ? { entram: m.depois.saem } : {}),
        },
        before,
      )
      break
    }
    case 'cofre':
    case 'conexao':
    case 'maquina': {
      if (m.acao === 'apagar')
        throw new Error(
          'what was deleted from the vault, apps or machines does not come back; register it again through the screen',
        )
      if (m.alvoTipo === 'cofre') {
        const it = db.vaultItem(m.alvoId)
        if (!it) throw new Error('the vault item no longer exists')
        const current = currentOf(it)
        const x = db.updateVaultItem(it.id, before)
        if (x) notify({ tipo: 'cofre', item: x })
        rollback = register(current, before)
      } else if (m.alvoTipo === 'conexao') {
        const c = db.connection(m.alvoId)
        if (!c) throw new Error('the app no longer exists')
        const current = {
          ...('nome' in before ? { nome: c.nome } : {}),
          ...('ligada' in before ? { ligada: c.estado !== 'disconnected' } : {}),
        }
        const x = changeConnection(db, c, before as { nome?: string; ligada?: boolean }, hooks)
        notify({ tipo: 'conexao', conexao: x })
        rollback = register(current, before)
      } else {
        const mq = db.machine(m.alvoId)
        if (!mq) throw new Error('the machine no longer exists')
        const x = db.updateMachine(mq.id, { nome: String(before.nome ?? mq.nome) }) as Machine
        notify({ tipo: 'maquina', maquina: x })
        rollback = register({ nome: mq.nome }, before)
      }
      break
    }
  }
  db.undoneMark(m.id, personId)
  notify({ tipo: 'mudanca', mudanca: db.change(m.id) as ManagementChange })
  notify({ tipo: 'mudanca', mudanca: rollback })
  db.register({
    workspaceId: ws.id,
    tipo: 'gestao.desfeita',
    atorTipo: 'person',
    atorId: personId,
    resumo: coreTranslator(language).t('gestao.desfezResumo', { resumo: summaryChange(m) }),
    dados: { mudancaId: m.id, desfazId: rollback.id },
  })
  return rollback
}

export const summaryChange = changeSummary
