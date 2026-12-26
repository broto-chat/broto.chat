import type { Agent } from './agent'
import type { AutonomyPolicy } from './autonomy'
import type { Id } from './id'
import { withTexts } from './lazyTexts'
import type { Run } from './run'
import { effectiveAccess } from './tools'
import type { Scope } from './visibility'
import type { Role } from './workspace'

export type Permission =
  | 'conversas.enviar'
  | 'canais.criar'
  | 'canais.gerenciar'
  | 'agentes.conversar'
  | 'agentes.criar'
  | 'agentes.editar'
  | 'agentes.aprovar'
  | 'autonomia.gerenciar'
  | 'rotinas.criar'
  | 'equipe.organizar'
  | 'equipe.ver_tudo'
  | 'apps.conectar'
  | 'maquinas.gerenciar'
  | 'cofre.gerenciar'
  | 'chaves.ia'
  | 'wiki.editar'
  | 'memoria.revisar'
  | 'pessoas.convidar'
  | 'pessoas.gerenciar'
  | 'cargos.gerenciar'
  | 'custos.ver'
  | 'auditoria.ver'
  | 'workspace.ajustes'

export interface PermissionInfo {
  id: Permission
  titulo: string
  descricao: string
}

const permission = (id: Permission): PermissionInfo =>
  withTexts({ id }, { titulo: `team.perm.${id}.title`, descricao: `team.perm.${id}.desc` })

const group = (key: string, ids: Permission[]): { titulo: string; itens: PermissionInfo[] } =>
  withTexts({ itens: ids.map(permission) }, { titulo: `team.perm.group.${key}` })

export const PERMISSION_GROUPS: { titulo: string; itens: PermissionInfo[] }[] = [
  group('conversations', ['conversas.enviar', 'canais.criar', 'canais.gerenciar']),
  group('agents', [
    'agentes.conversar',
    'agentes.criar',
    'autonomia.gerenciar',
    'agentes.editar',
    'agentes.aprovar',
    'rotinas.criar',
    'equipe.organizar',
    'equipe.ver_tudo',
  ]),
  group('appsMachines', ['apps.conectar', 'maquinas.gerenciar', 'cofre.gerenciar', 'chaves.ia']),
  group('wikiMemory', ['wiki.editar', 'memoria.revisar']),
  group('workspace', [
    'pessoas.convidar',
    'pessoas.gerenciar',
    'cargos.gerenciar',
    'custos.ver',
    'auditoria.ver',
    'workspace.ajustes',
  ]),
]

export const PERMISSIONS: PermissionInfo[] = PERMISSION_GROUPS.flatMap((g) => g.itens)
export const ALL_PERMISSIONS = PERMISSIONS.map((p) => p.id)

export const ALL_DEFAULT_PERMISSIONS: Permission[] = [
  'conversas.enviar',
  'canais.criar',
  'agentes.conversar',
  'agentes.criar',
  'rotinas.criar',
  'wiki.editar',
  'memoria.revisar',
]

export interface TeamRole {
  id: Id
  workspaceId: Id
  nome: string
  cor: string
  descricao: string
  permissoes: Permission[]
  criadoEm: number
}

export interface TeamMember {
  id: Id
  nome: string
  email: string
  cargo: Role
  cargos: Id[]
  setores: Id[]
  escopo: Scope | null
}

export interface PermissionContext {
  cargo: Role
  cargos: Id[]
  todos: Permission[]
  cargosTime: TeamRole[]
}

export const mayGiveBaseRole = (giver: Role | null, role: Role): boolean =>
  role === 'member' || giver === 'owner' || (role === 'admin' && giver === 'admin')

type GroupMapping = { grupo: string; cargoTimeId: Id | null; setorId: Id | null }

export function newGroupAssignments(before: GroupMapping[], after: GroupMapping[]) {
  const added = (key: 'cargoTimeId' | 'setorId') =>
    after.flatMap((g) => {
      const id = g[key]
      return id && !before.some((b) => b.grupo === g.grupo && b[key] === id) ? [id] : []
    })
  return { roles: added('cargoTimeId'), departments: added('setorId') }
}

export function permissionsOf(c: PermissionContext): Set<Permission> {
  if (c.cargo === 'owner' || c.cargo === 'admin') return new Set(ALL_PERMISSIONS)
  const s = new Set<Permission>(c.todos)
  for (const id of c.cargos) for (const p of c.cargosTime.find((x) => x.id === id)?.permissoes ?? []) s.add(p)
  return s
}

export type ChannelAction = 'enviar' | 'chamar' | 'gerenciar'
export type ExceptionValue = 'permitir' | 'negar'

export interface ChannelException {
  alvo: string
  enviar?: ExceptionValue
  chamar?: ExceptionValue
  gerenciar?: ExceptionValue
}

export const CHANNEL_ACTIONS: { id: ChannelAction; titulo: string; descricao: string; padrao: Permission }[] =
  [
    withTexts(
      { id: 'enviar' as const, padrao: 'conversas.enviar' as const },
      { titulo: 'team.channel.enviar.title', descricao: 'team.channel.enviar.desc' },
    ),
    withTexts(
      { id: 'chamar' as const, padrao: 'agentes.conversar' as const },
      { titulo: 'team.channel.chamar.title', descricao: 'team.channel.chamar.desc' },
    ),
    withTexts(
      { id: 'gerenciar' as const, padrao: 'canais.gerenciar' as const },
      { titulo: 'team.channel.gerenciar.title', descricao: 'team.channel.gerenciar.desc' },
    ),
  ]

export function canInChannel(
  action: ChannelAction,
  personId: Id,
  c: PermissionContext,
  exceptions: ChannelException[],
): { pode: boolean; por: 'dono' | 'pessoa' | 'cargo' | 'todos' | 'padrao' } {
  if (c.cargo === 'owner') return { pode: true, por: 'dono' }
  const ofOf = (target: string) => exceptions.find((e) => e.alvo === target)?.[action]
  const person = ofOf(`pessoa:${personId}`)
  if (person) return { pode: person === 'permitir', por: 'pessoa' }
  const ofRoles = [`cargo:${c.cargo}`, ...c.cargos.map((id) => `cargo:${id}`)].map(ofOf).filter(Boolean)
  if (ofRoles.length) return { pode: ofRoles.includes('permitir'), por: 'cargo' }
  const all = ofOf('todos')
  if (all) return { pode: all === 'permitir', por: 'todos' }
  const defaultValue = CHANNEL_ACTIONS.find((a) => a.id === action)?.padrao as Permission
  return { pode: permissionsOf(c).has(defaultValue), por: 'padrao' }
}

export interface Department {
  id: Id
  workspaceId: Id
  nome: string
  cor: string
  responsavelId: Id | null
  substitutoId: Id | null
  supervisorId: Id | null
  autonomia: AutonomyPolicy
  ordem: number
  criadoEm: number
}

export function whoHandles(
  a: Pick<Agent, 'responsavelId' | 'setorId'>,
  departments: Department[],
): Id | null {
  if (a.responsavelId) return a.responsavelId
  return departments.find((s) => s.id === a.setorId)?.responsavelId ?? null
}

export function canApprove(
  personId: Id,
  a: Pick<Agent, 'responsavelId' | 'setorId'>,
  departments: Department[],
  permissions: Set<Permission>,
): boolean {
  if (permissions.has('agentes.aprovar')) return true
  if (a.responsavelId === personId) return true
  const s = departments.find((x) => x.id === a.setorId)
  return !!s && (s.responsavelId === personId || s.substitutoId === personId)
}

export function requestDestination(
  a: Pick<Agent, 'responsavelId' | 'setorId'>,
  departments: Department[],
): Id[] | null {
  const s = departments.find((x) => x.id === a.setorId)
  const ids = [a.responsavelId, s?.responsavelId, s?.substitutoId].filter((x): x is Id => !!x)
  return ids.length ? [...new Set(ids)] : null
}

export const manageAgent = (personId: Id, a: Pick<Agent, 'responsavelId'>, permissions: Set<Permission>) =>
  a.responsavelId === personId || permissions.has('agentes.editar') || permissions.has('equipe.organizar')

export const maintainsItem = (
  personId: Id,
  item: { createdBy?: Id },
  a: Pick<Agent, 'responsavelId'>,
  permissions: Set<Permission>,
) => item.createdBy === personId || manageAgent(personId, a, permissions)

export function createCycle(agentId: Id, replyA: Id | null, agents: Pick<Agent, 'id' | 'respondeA'>[]) {
  let current = replyA
  const seen = new Set<Id>()
  while (current) {
    if (current === agentId) return true
    if (seen.has(current)) return false
    seen.add(current)
    current = agents.find((x) => x.id === current)?.respondeA ?? null
  }
  return false
}

export interface WhoSpeaks {
  todos: boolean
  cargos: string[]
  pessoas: Id[]
}

export const DEFAULT_SPEECH_WHO: WhoSpeaks = { todos: true, cargos: [], pessoas: [] }

export function canSpeak(
  personId: Id,
  a: Pick<Agent, 'responsavelId' | 'quemFala'>,
  c: PermissionContext,
): boolean {
  if (c.cargo === 'owner' || c.cargo === 'admin') return true
  if (!permissionsOf(c).has('agentes.conversar')) return false
  if (a.responsavelId === personId) return true
  const q = a.quemFala ?? DEFAULT_SPEECH_WHO
  if (q.todos) return true
  if (q.pessoas.includes(personId)) return true
  return [c.cargo, ...c.cargos].some((x) => q.cargos.includes(x))
}

export function canWorkOnTask(
  personId: Id,
  agent: Pick<Agent, 'responsavelId' | 'quemFala'> | null,
  c: PermissionContext,
): boolean {
  if (!permissionsOf(c).has('rotinas.criar')) return false
  return !agent || canSpeak(personId, agent, c)
}

export function agentTabRights(
  personId: Id,
  a: Pick<Agent, 'id' | 'responsavelId' | 'quemFala' | 'acessos'>,
  c: PermissionContext,
  permissions: Set<Permission>,
  mainId: Id | null,
): { memory: boolean; organize: boolean; routines: boolean } {
  const guarded = effectiveAccess(a, 'management', mainId) !== 'none' && !permissions.has('workspace.ajustes')
  const open = !guarded && canSpeak(personId, a, c)
  return {
    memory: open && permissions.has('memoria.revisar'),
    organize: open && permissions.has('agentes.editar'),
    routines: open && permissions.has('rotinas.criar'),
  }
}

export interface PersonLimits {
  padrao: number | null
  porCargo: Record<string, number | null>
  porPessoa: Record<Id, number | null>
  noLimite: 'parar' | 'avisar'
  aviso80: boolean
}

export const DEFAULT_LIMITS: PersonLimits = {
  padrao: null,
  porCargo: {},
  porPessoa: {},
  noLimite: 'parar',
  aviso80: true,
}

export function limitOf(
  m: Pick<TeamMember, 'id' | 'cargo' | 'cargos'>,
  l: PersonLimits,
): { valor: number | null; origem: 'pessoa' | 'cargo' | 'padrao' | 'dono' } {
  if (m.cargo === 'owner') return { valor: null, origem: 'dono' }
  if (m.id in l.porPessoa) return { valor: l.porPessoa[m.id] ?? null, origem: 'pessoa' }
  const keys = [m.cargo, ...m.cargos].filter((k) => k in l.porCargo)
  if (keys.length) {
    const values = keys.map((k) => l.porCargo[k] ?? null)
    return { valor: values.includes(null) ? null : Math.max(...(values as number[])), origem: 'cargo' }
  }
  return { valor: l.padrao, origem: 'padrao' }
}

export interface PersonUsage {
  pessoaId: Id
  pedidos: number
  gasto: number
  agentes: { agenteId: Id; pedidos: number }[]
}

export function usageSumByPerson(
  runs: Pick<Run, 'agenteId' | 'pessoaId' | 'tokensEntrada' | 'tokensSaida'>[],
  price: (agentId: Id, input: number, output: number) => number,
  owner: (agentId: Id) => Id | null,
): PersonUsage[] {
  const by = new Map<Id, PersonUsage & { conta: Map<Id, number> }>()
  for (const e of runs) {
    const p = e.pessoaId ?? owner(e.agenteId)
    if (!p) continue
    let u = by.get(p)
    if (!u) {
      u = { pessoaId: p, pedidos: 0, gasto: 0, agentes: [], conta: new Map() }
      by.set(p, u)
    }
    u.pedidos++
    u.gasto += price(e.agenteId, e.tokensEntrada, e.tokensSaida)
    u.conta.set(e.agenteId, (u.conta.get(e.agenteId) ?? 0) + 1)
  }
  return [...by.values()].map(({ conta, ...u }) => ({
    ...u,
    agentes: [...conta.entries()]
      .map(([agentId, requests]) => ({ agenteId: agentId, pedidos: requests }))
      .sort((a, b) => b.pedidos - a.pedidos),
  }))
}

export function monthStart(t = Date.now()) {
  const d = new Date(t)
  d.setDate(1)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}
