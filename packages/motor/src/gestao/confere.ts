import type { Db } from '@broto/db'
import {
  type Connection,
  type Conversation,
  canInChannel,
  type Id,
  type Invite,
  itemPermissions,
  type Machine,
  type ManagementItem,
  type Participant,
  type Permission,
  permissionsOf,
  type TeamMember,
  type Workspace,
} from '@broto/tipos'
import { validate } from '@broto/tipos/cron'

export interface GanchosGestao {
  convidou?: (convite: Invite, ws: Workspace, quem: Id | null) => void
  conexaoMudou?: (conexao: Connection, ligar: boolean | undefined) => void
  conexaoApagada?: (conexao: Connection) => void
  maquinaApagada?: (maquina: Machine) => void
}

export interface Autor {
  tipo: 'person' | 'agent'
  id: Id | null
  emNomeDe: Id | null
  execucaoId?: Id | null
  propostaId?: Id | null
  motivo?: string
}

export function permissoesDaPessoa(db: Db, ws: Workspace, pessoaId: Id | null): Set<Permission> {
  if (!pessoaId) return new Set()
  const m = db.member(ws.id, pessoaId)
  if (!m) return new Set()
  return permissionsOf({
    cargo: m.cargo,
    cargos: m.cargos,
    todos: ws.ajustes.permissoesTodos,
    cargosTime: db.teamRoles(ws.id),
  })
}

export function canalDoWs(db: Db, ws: Workspace, id: Id): Conversation {
  const c = doWs(db.conversation(id), ws, 'canal')
  if (c.tipo !== 'channel') throw new Error('channel not found')
  return c
}

export function quemEntra(db: Db, p: Participant): string {
  return p.tipo === 'agent' ? `@${db.agent(p.id)?.nome ?? '?'}` : (db.person(p.id)?.nome ?? '?')
}

export const nomeDe = (db: Db) => (id: Id) => db.agent(id)?.nome ?? 'unknown agent'

const doWs = <T extends { workspaceId: Id }>(x: T | null, ws: Workspace, o: string): T => {
  if (!x || x.workspaceId !== ws.id) throw new Error(`${o} not found`)
  return x
}

export function confereItem(db: Db, ws: Workspace, item: ManagementItem, pessoaId: Id | null) {
  if (!pessoaId)
    throw new Error('there is no person to make this change on behalf of; propose it instead of applying it')
  const perms = permissoesDaPessoa(db, ws, pessoaId)
  const exige = [...itemPermissions(item)]
  if ((item.tipo === 'criar_agente' || item.tipo === 'alterar_agente') && item.dados.acessos?.gestao)
    exige.push('workspace.ajustes')
  const falta = exige.filter((p) => !perms.has(p))
  if (item.tipo === 'alterar_agente' && falta.length === 1 && falta[0] === 'agentes.editar') {
    if (db.agent(item.agenteId)?.responsavelId === pessoaId) falta.length = 0
  }
  if (item.tipo === 'alterar_setor' && falta.length === 1 && falta[0] === 'equipe.organizar') {
    const st = db.department(item.setorId)
    if (st && (st.responsavelId === pessoaId || st.substitutoId === pessoaId)) falta.length = 0
  }
  if ((item.tipo === 'alterar_canal' || item.tipo === 'apagar_canal') && falta.length) {
    const conv = db.conversation(item.conversaId)
    const m = db.member(ws.id, pessoaId)
    if (conv && m) {
      const ctxPerm = {
        cargo: m.cargo,
        cargos: m.cargos,
        todos: ws.ajustes.permissoesTodos,
        cargosTime: db.teamRoles(ws.id),
      }
      if (canInChannel('gerenciar', pessoaId, ctxPerm, conv.permissoes ?? []).pode) falta.length = 0
    }
  }
  if (falta.length) throw new Error(`whoever asked does not have permission for this (${falta.join(', ')})`)
  confereDados(db, ws, item)
  confereQuemPode(db, ws, item, pessoaId, perms)
}

function confereQuemPode(db: Db, ws: Workspace, item: ManagementItem, pessoaId: Id, perms: Set<Permission>) {
  const darSo = (novas: Permission[], antes: Permission[] = []) => {
    const falta = novas.filter((p) => !antes.includes(p) && !perms.has(p))
    if (falta.length)
      throw new Error(`whoever asked cannot grant what they do not have (${falta.join(', ')})`)
  }
  if (item.tipo === 'criar_cargo') darSo(item.dados.permissoes ?? [])
  if (item.tipo === 'alterar_cargo' && item.dados.permissoes)
    darSo(item.dados.permissoes, db.teamRole(item.cargoId)?.permissoes)
  if (item.tipo === 'alterar_pessoa') {
    const alvo = db.member(ws.id, item.pessoaId) as TeamMember
    if (item.dados.cargo !== undefined && item.dados.cargo !== alvo.cargo) {
      if (db.role(ws.id, pessoaId) !== 'owner') throw new Error("only an owner changes people's roles")
      if (alvo.cargo === 'owner') throw new Error("an owner's role can only be changed through the screen")
    }
    const novos = (item.dados.cargos ?? []).filter((id) => !alvo.cargos.includes(id))
    for (const id of novos) darSo(db.teamRole(id)?.permissoes ?? [])
  }
  if (item.tipo === 'remover_pessoa') {
    if (item.pessoaId === pessoaId) throw new Error('to leave the team, use the screen')
    if (db.role(ws.id, item.pessoaId) === 'owner')
      throw new Error('an owner can only leave the team through the screen')
  }
}

export function confereDados(db: Db, ws: Workspace, item: ManagementItem) {
  const membro = (id: Id | null | undefined, o: string) => {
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
        const outro = db.agentByName(ws.id, d.nome)
        if (outro && (item.tipo === 'criar_agente' || outro.id !== item.agenteId))
          throw new Error(`an agent named ${d.nome} already exists`)
      }
      if (d.setorId && !db.departments(ws.id).some((s) => s.id === d.setorId))
        throw new Error('sector not found')
      membro(d.responsavelId, 'the owner')
      if (d.maquinaId) doWs(db.machine(d.maquinaId), ws, 'machine')
      return
    }
    case 'criar_rotina': {
      const a = db.agent(item.agenteId)
      if (!a || a.workspaceId !== ws.id || a.arquivado) throw new Error('agent not found')
      const erro = validate(item.dados.quando)
      if (erro) throw new Error(`quando: ${erro}`)
      return
    }
    case 'alterar_ajustes':
      return
    case 'convidar_pessoa': {
      if (!emailValido(item.dados.email)) throw new Error('invalid email')
      const ja = db.personByEmail(item.dados.email)
      if (ja && db.role(ws.id, ja.id)) throw new Error(`${ja.nome} is already on the team`)
      return
    }
    case 'alterar_pessoa': {
      if (!db.member(ws.id, item.pessoaId)) throw new Error('that person is not on the team')
      const cargos = new Set(db.teamRoles(ws.id).map((c) => c.id))
      if (item.dados.cargos?.some((id) => !cargos.has(id))) throw new Error('role not found')
      const setores = new Set(db.departments(ws.id).map((s) => s.id))
      if (item.dados.setores?.some((id) => !setores.has(id))) throw new Error('sector not found')
      return
    }
    case 'remover_pessoa':
      if (!db.member(ws.id, item.pessoaId)) throw new Error('that person is not on the team')
      return
    case 'criar_cargo':
    case 'alterar_cargo': {
      const atual = item.tipo === 'alterar_cargo' ? doWs(db.teamRole(item.cargoId), ws, 'role') : null
      const nome = item.dados.nome?.toLowerCase()
      if (nome && db.teamRoles(ws.id).some((c) => c.nome.toLowerCase() === nome && c.id !== atual?.id))
        throw new Error(`the role ${item.dados.nome} already exists`)
      return
    }
    case 'apagar_cargo':
      doWs(db.teamRole(item.cargoId), ws, 'role')
      return
    case 'criar_setor':
    case 'alterar_setor': {
      const atual = item.tipo === 'alterar_setor' ? doWs(db.department(item.setorId), ws, 'sector') : null
      const nome = item.dados.nome?.toLowerCase()
      if (nome && db.departments(ws.id).some((s) => s.nome.toLowerCase() === nome && s.id !== atual?.id))
        throw new Error(`the sector ${item.dados.nome} already exists`)
      membro(item.dados.responsavelId, 'the lead')
      membro(item.dados.substitutoId, 'the substitute')
      return
    }
    case 'apagar_setor':
      doWs(db.department(item.setorId), ws, 'sector')
      return
    case 'criar_canal':
    case 'alterar_canal': {
      const atual = item.tipo === 'alterar_canal' ? canalDoWs(db, ws, item.conversaId) : null
      const nome = item.dados.nome?.toLowerCase()
      if (nome && db.channels(ws.id).some((c) => c.nome.toLowerCase() === nome && c.id !== atual?.id))
        throw new Error(`the channel #${item.dados.nome} already exists`)
      for (const p of [...(item.dados.entram ?? []), ...(item.dados.saem ?? [])]) {
        if (p.tipo === 'person' ? !db.member(ws.id, p.id) : db.agent(p.id)?.workspaceId !== ws.id)
          throw new Error('whoever joins or leaves the channel is not on the team')
      }
      return
    }
    case 'apagar_canal':
      canalDoWs(db, ws, item.conversaId)
      return
    case 'alterar_cofre':
    case 'apagar_cofre': {
      doWs(db.vaultItem(item.itemId), ws, 'vault item')
      if (item.tipo === 'alterar_cofre')
        for (const id of item.dados.agentes ?? []) {
          const a = db.agent(id)
          if (!a || a.workspaceId !== ws.id) throw new Error('agent not found')
        }
      return
    }
    case 'alterar_conexao':
    case 'apagar_conexao':
      doWs(db.connection(item.conexaoId), ws, 'app')
      return
    case 'alterar_maquina':
    case 'apagar_maquina': {
      const m = doWs(db.machine(item.maquinaId), ws, 'machine')
      if (item.tipo === 'apagar_maquina' && m.nuvem)
        throw new Error('this machine is a cloud VPS; delete it through the machines screen')
      return
    }
  }
}

export const so = (o: object, chaves: string[]) =>
  Object.fromEntries(chaves.filter((k) => k in o).map((k) => [k, (o as Record<string, unknown>)[k]]))

export function emailValido(email: string) {
  if (/\s/.test(email)) return false
  const partes = email.split('@')
  if (partes.length !== 2) return false
  const local = partes[0] ?? ''
  const dominio = partes[1] ?? ''
  return local.length > 0 && dominio.slice(1, -1).includes('.')
}
