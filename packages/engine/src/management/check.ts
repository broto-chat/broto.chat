import type { Db } from '@broto/db'
import {
  type Connection,
  type Conversation,
  canInChannel,
  editsManagerPrompt,
  effectiveAccess,
  type Id,
  type Invite,
  itemPermissions,
  type Machine,
  type ManagementItem,
  mayGiveBaseRole,
  type Participant,
  type Permission,
  permissionsOf,
  type Routine,
  type TeamMember,
  type Workspace,
} from '@broto/types'
import { validate } from '@broto/types/cron'

export interface ManagementHooks {
  convidou?: (invite: Invite, ws: Workspace, who: Id | null) => void
  conexaoMudou?: (connection: Connection, enable: boolean | undefined) => void
  conexaoApagada?: (connection: Connection) => void
  maquinaApagada?: (machine: Machine) => void
}

export interface Author {
  tipo: 'person' | 'agent'
  id: Id | null
  emNomeDe: Id | null
  execucaoId?: Id | null
  propostaId?: Id | null
  motivo?: string
}

export function personPermissions(db: Db, ws: Workspace, personId: Id | null): Set<Permission> {
  if (!personId) return new Set()
  const m = db.member(ws.id, personId)
  if (!m) return new Set()
  return permissionsOf({
    cargo: m.cargo,
    cargos: m.cargos,
    todos: ws.ajustes.permissoesTodos,
    cargosTime: db.teamRoles(ws.id),
  })
}

export function teachesManager(db: Db, ws: Workspace, agentId: Id | null): boolean {
  const mainId = ws.ajustes.principalId ?? null
  const agent = agentId ? db.agent(agentId) : null
  const readers = agentId ? (agent ? [agent] : []) : db.agents(ws.id)
  return readers.some((a) => effectiveAccess(a, 'management', mainId) !== 'none')
}

export function mayTeach(db: Db, ws: Workspace, agentId: Id | null, personId: Id | null): boolean {
  return !teachesManager(db, ws, agentId) || personPermissions(db, ws, personId).has('workspace.ajustes')
}

export function leftTheTeam(db: Db, workspaceId: Id, personId: Id | null | undefined): boolean {
  return !!personId && !db.role(workspaceId, personId)
}

export function routineLimit(db: Db, ws: Workspace, personId: Id | null, agentId: Id): Id | null {
  const ownerLeft = leftTheTeam(db, ws.id, db.agent(agentId)?.responsavelId)
  return !ownerLeft && personPermissions(db, ws, personId).has('workspace.ajustes') ? null : personId
}

const sameText = (a: string, b: string) => a.replace(/\r\n/g, '\n').trim() === b.replace(/\r\n/g, '\n').trim()

export function routineLimitAfterEdit(
  db: Db,
  ws: Workspace,
  personId: Id,
  current: Routine,
  next: { instrucao?: string; quando?: string },
): { limitedTo?: Id | null } {
  if (next.instrucao !== undefined && !sameText(next.instrucao, current.instrucao))
    return { limitedTo: routineLimit(db, ws, personId, current.agenteId) }
  if (next.quando === undefined || next.quando === current.quando || current.limitedTo) return {}
  return { limitedTo: routineLimit(db, ws, personId, current.agenteId) }
}

export function wsChannel(db: Db, ws: Workspace, id: Id): Conversation {
  const c = ofWs(db.conversation(id), ws, 'canal')
  if (c.tipo !== 'channel') throw new Error('channel not found')
  return c
}

export function whoEnter(db: Db, p: Participant): string {
  return p.tipo === 'agent' ? `@${db.agent(p.id)?.nome ?? '?'}` : (db.person(p.id)?.nome ?? '?')
}

export const nameOf = (db: Db) => (id: Id) => db.agent(id)?.nome ?? 'unknown agent'

const ofWs = <T extends { workspaceId: Id }>(x: T | null, ws: Workspace, o: string): T => {
  if (!x || x.workspaceId !== ws.id) throw new Error(`${o} not found`)
  return x
}

export function checkItem(db: Db, ws: Workspace, item: ManagementItem, personId: Id | null) {
  if (!personId)
    throw new Error('there is no person to make this change on behalf of; propose it instead of applying it')
  const permissions = personPermissions(db, ws, personId)
  const demand = [...itemPermissions(item)]
  const target = item.tipo === 'alterar_agente' ? db.agent(item.agenteId) : null
  if (
    ((item.tipo === 'criar_agente' || item.tipo === 'alterar_agente') && item.dados.acessos?.management) ||
    (item.tipo === 'alterar_agente' &&
      target &&
      editsManagerPrompt(target, item.dados, ws.ajustes.principalId ?? null)) ||
    (item.tipo === 'criar_rotina' && teachesManager(db, ws, item.agenteId))
  )
    demand.push('workspace.ajustes')
  const miss = demand.filter((p) => !permissions.has(p))
  if (item.tipo === 'alterar_agente' && miss.length === 1 && miss[0] === 'agentes.editar') {
    if (db.agent(item.agenteId)?.responsavelId === personId) miss.length = 0
  }
  if (item.tipo === 'alterar_setor' && miss.length === 1 && miss[0] === 'equipe.organizar') {
    const st = db.department(item.setorId)
    if (st && (st.responsavelId === personId || st.substitutoId === personId)) miss.length = 0
  }
  if ((item.tipo === 'alterar_canal' || item.tipo === 'apagar_canal') && miss.length) {
    const conversation = db.conversation(item.conversaId)
    const m = db.member(ws.id, personId)
    if (conversation && m) {
      const ctxPerm = {
        cargo: m.cargo,
        cargos: m.cargos,
        todos: ws.ajustes.permissoesTodos,
        cargosTime: db.teamRoles(ws.id),
      }
      if (canInChannel('gerenciar', personId, ctxPerm, conversation.permissoes ?? []).pode) miss.length = 0
    }
  }
  if (miss.length) throw new Error(`whoever asked does not have permission for this (${miss.join(', ')})`)
  checkData(db, ws, item)
  checkWhoCan(db, ws, item, personId, permissions)
}

function checkWhoCan(
  db: Db,
  ws: Workspace,
  item: ManagementItem,
  personId: Id,
  permissions: Set<Permission>,
) {
  const giveOnly = (fresh: Permission[], before: Permission[] = []) => {
    const miss = fresh.filter((p) => !before.includes(p) && !permissions.has(p))
    if (miss.length) throw new Error(`whoever asked cannot grant what they do not have (${miss.join(', ')})`)
  }
  if (item.tipo === 'convidar_pessoa' && !mayGiveBaseRole(db.role(ws.id, personId), item.dados.cargo))
    throw new Error('only an owner or an admin invites an admin')
  if (item.tipo === 'criar_cargo') giveOnly(item.dados.permissoes ?? [])
  if (item.tipo === 'alterar_cargo' && item.dados.permissoes)
    giveOnly(item.dados.permissoes, db.teamRole(item.cargoId)?.permissoes)
  if (item.tipo === 'alterar_pessoa') {
    const target = db.member(ws.id, item.pessoaId) as TeamMember
    if (item.dados.cargo !== undefined && item.dados.cargo !== target.cargo) {
      if (db.role(ws.id, personId) !== 'owner') throw new Error("only an owner changes people's roles")
      if (target.cargo === 'owner') throw new Error("an owner's role can only be changed through the screen")
    }
    const fresh = (item.dados.cargos ?? []).filter((id) => !target.cargos.includes(id))
    for (const id of fresh) giveOnly(db.teamRole(id)?.permissoes ?? [])
  }
  if (item.tipo === 'remover_pessoa') {
    if (item.pessoaId === personId) throw new Error('to leave the team, use the screen')
    if (db.role(ws.id, item.pessoaId) === 'owner')
      throw new Error('an owner can only leave the team through the screen')
  }
}

export function checkData(db: Db, ws: Workspace, item: ManagementItem) {
  const member = (id: Id | null | undefined, o: string) => {
    if (id && !db.member(ws.id, id)) throw new Error(`${o} is not on the team`)
  }
  switch (item.tipo) {
    case 'criar_agente':
    case 'alterar_agente': {
      const d = item.dados
      if (item.tipo === 'alterar_agente') {
        const a = db.agent(item.agenteId)
        if (!a || a.workspaceId !== ws.id || a.arquivado) throw new Error('agent not found')
      }
      if (d.nome) {
        const other = db.agentByName(ws.id, d.nome)
        if (other && (item.tipo === 'criar_agente' || other.id !== item.agenteId))
          throw new Error(`an agent named ${d.nome} already exists`)
      }
      if (d.setorId && !db.departments(ws.id).some((s) => s.id === d.setorId))
        throw new Error('sector not found')
      member(d.responsavelId, 'the owner')
      if (d.maquinaId) ofWs(db.machine(d.maquinaId), ws, 'machine')
      return
    }
    case 'criar_rotina': {
      const a = db.agent(item.agenteId)
      if (!a || a.workspaceId !== ws.id || a.arquivado) throw new Error('agent not found')
      const error = validate(item.dados.quando)
      if (error) throw new Error(`quando: ${error}`)
      return
    }
    case 'alterar_ajustes':
      return
    case 'convidar_pessoa': {
      if (!validEmail(item.dados.email)) throw new Error('invalid email')
      const already = db.personByEmail(item.dados.email)
      if (already && db.role(ws.id, already.id)) throw new Error(`${already.nome} is already on the team`)
      return
    }
    case 'alterar_pessoa': {
      if (!db.member(ws.id, item.pessoaId)) throw new Error('that person is not on the team')
      const roles = new Set(db.teamRoles(ws.id).map((c) => c.id))
      if (item.dados.cargos?.some((id) => !roles.has(id))) throw new Error('role not found')
      const departments = new Set(db.departments(ws.id).map((s) => s.id))
      if (item.dados.setores?.some((id) => !departments.has(id))) throw new Error('sector not found')
      return
    }
    case 'remover_pessoa':
      if (!db.member(ws.id, item.pessoaId)) throw new Error('that person is not on the team')
      return
    case 'criar_cargo':
    case 'alterar_cargo': {
      const current = item.tipo === 'alterar_cargo' ? ofWs(db.teamRole(item.cargoId), ws, 'role') : null
      const name = item.dados.nome?.toLowerCase()
      if (name && db.teamRoles(ws.id).some((c) => c.nome.toLowerCase() === name && c.id !== current?.id))
        throw new Error(`the role ${item.dados.nome} already exists`)
      return
    }
    case 'apagar_cargo':
      ofWs(db.teamRole(item.cargoId), ws, 'role')
      return
    case 'criar_setor':
    case 'alterar_setor': {
      const current = item.tipo === 'alterar_setor' ? ofWs(db.department(item.setorId), ws, 'sector') : null
      const name = item.dados.nome?.toLowerCase()
      if (name && db.departments(ws.id).some((s) => s.nome.toLowerCase() === name && s.id !== current?.id))
        throw new Error(`the sector ${item.dados.nome} already exists`)
      member(item.dados.responsavelId, 'the lead')
      member(item.dados.substitutoId, 'the substitute')
      return
    }
    case 'apagar_setor':
      ofWs(db.department(item.setorId), ws, 'sector')
      return
    case 'criar_canal':
    case 'alterar_canal': {
      const current = item.tipo === 'alterar_canal' ? wsChannel(db, ws, item.conversaId) : null
      const name = item.dados.nome?.toLowerCase()
      if (name && db.channels(ws.id).some((c) => c.nome.toLowerCase() === name && c.id !== current?.id))
        throw new Error(`the channel #${item.dados.nome} already exists`)
      for (const p of [...(item.dados.entram ?? []), ...(item.dados.saem ?? [])]) {
        if (p.tipo === 'person' ? !db.member(ws.id, p.id) : db.agent(p.id)?.workspaceId !== ws.id)
          throw new Error('whoever joins or leaves the channel is not on the team')
      }
      return
    }
    case 'apagar_canal':
      wsChannel(db, ws, item.conversaId)
      return
    case 'alterar_cofre':
    case 'apagar_cofre': {
      ofWs(db.vaultItem(item.itemId), ws, 'vault item')
      if (item.tipo === 'alterar_cofre')
        for (const id of item.dados.agentes ?? []) {
          const a = db.agent(id)
          if (!a || a.workspaceId !== ws.id) throw new Error('agent not found')
        }
      return
    }
    case 'alterar_conexao':
    case 'apagar_conexao':
      ofWs(db.connection(item.conexaoId), ws, 'app')
      return
    case 'alterar_maquina':
    case 'apagar_maquina': {
      const m = ofWs(db.machine(item.maquinaId), ws, 'machine')
      if (item.tipo === 'apagar_maquina' && m.nuvem)
        throw new Error('this machine is a cloud VPS; delete it through the machines screen')
      return
    }
  }
}

export const only = (o: object, keys: string[]) =>
  Object.fromEntries(keys.filter((k) => k in o).map((k) => [k, (o as Record<string, unknown>)[k]]))

export function validEmail(email: string) {
  if (/\s/.test(email)) return false
  const parts = email.split('@')
  if (parts.length !== 2) return false
  const local = parts[0] ?? ''
  const domain = parts[1] ?? ''
  return local.length > 0 && domain.slice(1, -1).includes('.')
}
