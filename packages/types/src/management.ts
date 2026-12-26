import type { Agent } from './agent'
import { BROTO_COLORS } from './appearance'
import type { AutonomyMode, AutonomyPolicy } from './autonomy'
import { translate } from './i18n'
import type { Id } from './id'
import type { Provider } from './providers'
import { englishAccesses, englishRole, englishValue } from './renamedValues'
import { ALL_PERMISSIONS, type Permission } from './team'
import { translatedRecord } from './translatedRecord'
import type { Scope } from './visibility'

export type ChangeTarget =
  | 'agente'
  | 'workspace'
  | 'rotina'
  | 'pessoa'
  | 'convite'
  | 'cargo'
  | 'setor'
  | 'cofre'
  | 'conexao'
  | 'maquina'
  | 'canal'

export const TARGET_NAME: Record<ChangeTarget, string> = translatedRecord({
  agente: 'mgmt.target.agent',
  workspace: 'mgmt.target.workspace',
  rotina: 'mgmt.target.routine',
  pessoa: '',
  convite: 'mgmt.target.invite',
  cargo: 'mgmt.target.role',
  setor: 'mgmt.target.department',
  cofre: 'mgmt.target.vault',
  conexao: 'mgmt.target.connection',
  maquina: 'mgmt.target.machine',
  canal: 'mgmt.target.channel',
})

export interface ManagementChange {
  id: Id
  workspaceId: Id
  alvoTipo: ChangeTarget
  alvoId: Id
  alvoNome: string
  acao: 'criar' | 'alterar' | 'apagar' | 'desfazer'
  antes: Record<string, unknown> | null
  depois: Record<string, unknown>
  autorTipo: 'person' | 'agent'
  autorId: Id | null
  emNomeDe: Id | null
  execucaoId: Id | null
  propostaId: Id | null
  motivo: string
  desfeitaEm: number | null
  desfeitaPor: Id | null
  criadoEm: number
}

export const AGENT_FIELDS = [
  'nome',
  'funcao',
  'instrucoes',
  'cor',
  'provedor',
  'modelo',
  'esforco',
  'setorId',
  'responsavelId',
  'acessos',
  'autonomia',
  'pausado',
  'limiteMensal',
  'maquinaId',
] as const satisfies readonly (keyof Agent)[]
export type AgentField = (typeof AGENT_FIELDS)[number]

export const SETTINGS_FIELDS = ['autonomia', 'linguagem', 'tetoMensal', 'visibilidade', 'fuso'] as const
export type AdjustmentField = (typeof SETTINGS_FIELDS)[number]

export type AgentData = Partial<Omit<Pick<Agent, AgentField>, 'autonomia'>> & {
  autonomia?: Partial<AutonomyPolicy>
}

export type ManagementItem =
  | { tipo: 'criar_agente'; dados: AgentData & { nome: string; setorNome?: string } }
  | { tipo: 'alterar_agente'; agenteId: Id; dados: AgentData }
  | { tipo: 'alterar_ajustes'; dados: Record<string, unknown> }
  | {
      tipo: 'criar_rotina'
      agenteId: Id
      dados: { nome: string; quando: string; instrucao: string; conversaId?: Id | null }
    }
  | { tipo: 'convidar_pessoa'; dados: { email: string; cargo: BaseRole } }
  | { tipo: 'alterar_pessoa'; pessoaId: Id; alvo: string; dados: PersonData }
  | { tipo: 'remover_pessoa'; pessoaId: Id; alvo: string }
  | { tipo: 'criar_cargo'; dados: RoleData & { nome: string } }
  | { tipo: 'alterar_cargo'; cargoId: Id; alvo: string; dados: RoleData }
  | { tipo: 'apagar_cargo'; cargoId: Id; alvo: string }
  | { tipo: 'criar_setor'; dados: DepartmentData & { nome: string } }
  | { tipo: 'alterar_setor'; setorId: Id; alvo: string; dados: DepartmentData }
  | { tipo: 'apagar_setor'; setorId: Id; alvo: string }
  | { tipo: 'alterar_cofre'; itemId: Id; alvo: string; dados: VaultData }
  | { tipo: 'apagar_cofre'; itemId: Id; alvo: string }
  | { tipo: 'alterar_conexao'; conexaoId: Id; alvo: string; dados: { nome?: string; ligada?: boolean } }
  | { tipo: 'apagar_conexao'; conexaoId: Id; alvo: string }
  | { tipo: 'alterar_maquina'; maquinaId: Id; alvo: string; dados: { nome: string } }
  | { tipo: 'apagar_maquina'; maquinaId: Id; alvo: string }
  | { tipo: 'criar_canal'; dados: ChannelData & { nome: string } }
  | { tipo: 'alterar_canal'; conversaId: Id; alvo: string; dados: ChannelData }
  | { tipo: 'apagar_canal'; conversaId: Id; alvo: string }

export type BaseRole = 'admin' | 'member'
export interface PersonData {
  cargo?: BaseRole
  cargos?: Id[]
  setores?: Id[]
  escopo?: Scope | null
}
export interface RoleData {
  nome?: string
  cor?: string
  descricao?: string
  permissoes?: Permission[]
}
export interface DepartmentData {
  nome?: string
  cor?: string
  responsavelId?: Id | null
  substitutoId?: Id | null
  autonomia?: Partial<AutonomyPolicy>
}
export interface ChannelData {
  nome?: string
  descricao?: string
  entram?: { tipo: 'person' | 'agent'; id: Id }[]
  saem?: { tipo: 'person' | 'agent'; id: Id }[]
}
export interface VaultData {
  nome?: string
  descricao?: string
  agentes?: Id[] | null
  expiraEm?: number | null
}

export const ITEMS_WITHOUT_ROLLBACK: ManagementItem['tipo'][] = [
  'apagar_cofre',
  'apagar_conexao',
  'apagar_maquina',
  'apagar_canal',
]

export type ProposalState = 'open' | 'applied' | 'declined' | 'failed'

export interface Proposal {
  id: Id
  workspaceId: Id
  agenteId: Id
  execucaoId: Id | null
  conversaId: Id | null
  titulo: string
  porque: string
  itens: ManagementItem[]
  estado: ProposalState
  decididaPor: Id | null
  decididaEm: number | null
  erro: string | null
  criadoEm: number
}

export function itemPermissions(item: ManagementItem): Permission[] {
  const autonomy = (d: object) => ('autonomia' in d && d.autonomia ? (['autonomia.gerenciar'] as const) : [])
  const machine = (d: object) => ('maquinaId' in d ? (['maquinas.gerenciar'] as const) : [])
  switch (item.tipo) {
    case 'criar_agente':
      return ['agentes.criar', ...autonomy(item.dados), ...machine(item.dados)]
    case 'alterar_agente':
      return ['agentes.editar', ...autonomy(item.dados), ...machine(item.dados)]
    case 'criar_rotina':
      return ['rotinas.criar']
    case 'alterar_ajustes':
      return ['workspace.ajustes', ...autonomy(item.dados)]
    case 'convidar_pessoa':
      return ['pessoas.convidar']
    case 'alterar_pessoa':
    case 'remover_pessoa':
      return ['pessoas.gerenciar']
    case 'criar_cargo':
    case 'alterar_cargo':
    case 'apagar_cargo':
      return ['cargos.gerenciar']
    case 'criar_setor':
    case 'apagar_setor':
      return ['equipe.organizar']
    case 'alterar_setor':
      return ['equipe.organizar', ...autonomy(item.dados)]
    case 'alterar_cofre':
    case 'apagar_cofre':
      return ['cofre.gerenciar']
    case 'alterar_conexao':
    case 'apagar_conexao':
      return ['apps.conectar']
    case 'alterar_maquina':
    case 'apagar_maquina':
      return ['maquinas.gerenciar']
    case 'criar_canal':
      return ['canais.criar']
    case 'alterar_canal':
    case 'apagar_canal':
      return ['canais.gerenciar']
  }
}

const VALID_PROVIDERS: Provider[] = ['demo', 'anthropic', 'openai', 'ollama', 'claude-code', 'codex']
const MODES: AutonomyMode[] = ['tudo', 'escrita', 'arriscado', 'automatico', 'autonomo']
const ACCESSES = ['none', 'read', 'write']

const text = (v: unknown, max: number, field: string) => {
  if (typeof v !== 'string') throw new Error(`${field} must be text`)
  return v.trim().slice(0, max)
}

export function clearAgentData(d: Record<string, unknown>): AgentData {
  const r: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(d)) {
    if (v === undefined) continue
    if (!(AGENT_FIELDS as readonly string[]).includes(k))
      throw new Error(`the field ${k} cannot be changed here`)
    if (k === 'nome') {
      const n = text(v, 40, 'nome')
      if (!/^[\p{L}\d][\p{L}\d _-]*$/u.test(n)) throw new Error('nome: use letters, numbers, space, _ or -')
      const problem = nameProblem(n)
      if (problem)
        throw new Error(
          `the name "${n}" ${problem}. Use a short person-like name, such as ${AGENT_NAMES.slice(0, 4).join(', ')}; what the agent does goes in funcao`,
        )
      r.nome = n
    } else if (k === 'funcao') r.funcao = text(v, 120, 'funcao')
    else if (k === 'instrucoes') r.instrucoes = text(v, 40_000, 'instrucoes')
    else if (k === 'modelo') r.modelo = text(v, 120, 'modelo')
    else if (k === 'cor') {
      if (!(BROTO_COLORS as readonly string[]).includes(String(v)))
        throw new Error(`cor: one of ${BROTO_COLORS.join(', ')}`)
      r.cor = v
    } else if (k === 'provedor') {
      if (!VALID_PROVIDERS.includes(v as Provider))
        throw new Error(`provedor: one of ${VALID_PROVIDERS.join(', ')}`)
      r.provedor = v
    } else if (k === 'esforco') {
      const effort = englishValue('agents.effort', v)
      if (!['low', 'medium', 'high'].includes(String(effort))) throw new Error('esforco: low, medium or high')
      r.esforco = effort
    } else if (k === 'setorId' || k === 'responsavelId') r[k] = v === null || v === '' ? null : text(v, 60, k)
    else if (k === 'pausado') r.pausado = Boolean(v)
    else if (k === 'limiteMensal') {
      if (v !== null && (typeof v !== 'number' || v < 0))
        throw new Error('limiteMensal: a number in US$ or null')
      r.limiteMensal = v
    } else if (k === 'acessos') {
      if (!v || typeof v !== 'object') throw new Error('acessos: {grupo: none|read|write}')
      const a: Record<string, string> = {}
      for (const [g, n] of Object.entries(v as Record<string, unknown>)) {
        const level = String(englishValue('agents.access', n))
        if (!ACCESSES.includes(level)) throw new Error(`access for ${g}: none, read or write`)
        a[g] = level
      }
      r.acessos = englishAccesses(a)
    } else if (k === 'autonomia') {
      const p = v as { modo?: unknown; regras?: unknown }
      if (!p || typeof p !== 'object') throw new Error('autonomia: {modo, regras}')
      if (p.modo !== null && p.modo !== undefined && !MODES.includes(p.modo as AutonomyMode))
        throw new Error(`modo: one of ${MODES.join(', ')}, or null to inherit`)
      r.autonomia = {
        ...('modo' in p ? { modo: (p.modo as AutonomyMode | null) ?? null } : {}),
        ...(Array.isArray(p.regras) ? { regras: p.regras } : {}),
      }
    }
  }
  return r as AgentData
}

export const AGENT_NAMES = [
  'Seiva',
  'Tutu',
  'Max',
  'Nina',
  'Rui',
  'Bia',
  'Teo',
  'Lu',
  'Gabi',
  'Duda',
  'Caco',
  'Mel',
  'Juca',
  'Lara',
  'Otto',
  'Malu',
  'Iris',
  'Bento',
  'Zeca',
  'Pipo',
  'Cora',
  'Davi',
  'Nico',
  'Lola',
  'Tito',
  'Fifi',
  'Dora',
  'Beto',
  'Lia',
  'Tom',
  'Juju',
  'Gil',
  'Nara',
  'Vavá',
  'Kika',
  'Dudu',
  'Mara',
  'Lelo',
  'Babi',
  'Rafa',
  'Tati',
  'Lino',
  'Nena',
  'Pepe',
  'Zuza',
  'Cacá',
  'Dadá',
  'Mimi',
  'Fefê',
  'Lalá',
  'Toni',
  'Vivi',
  'Joca',
  'Neca',
  'Bibi',
  'Didi',
  'Lulu',
  'Teca',
  'Noé',
  'Clara',
]

const ROLES =
  /\b(dev|devs|agente|bot|assistente|ia|ai|suporte|vendas|financeiro|marketing|backend|frontend|qa|helper|sim|projeto|time)\b/i

export function nameProblem(name: string): string | null {
  const n = name.trim()
  if (/\d/.test(n)) return 'has a number'
  if (n.split(/\s+/).length > 2) return 'has too many words'
  if (n.length > 14) return 'is long'
  if (ROLES.test(n)) return 'is a role, not a name'
  return null
}

export function suggestNames(used: string[], howMany = 4, random?: () => number): string[] {
  const already = new Set(used.map((u) => u.toLowerCase()))
  const free = AGENT_NAMES.filter((n) => !already.has(n.toLowerCase()))
  if (random)
    for (let i = free.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1))
      ;[free[i], free[j]] = [free[j] as string, free[i] as string]
    }
  return free.slice(0, howMany)
}

export function clearSettings(d: Record<string, unknown>): Record<string, unknown> {
  const r: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(d)) {
    if (v === undefined) continue
    if (!(SETTINGS_FIELDS as readonly string[]).includes(k))
      throw new Error(`the setting ${k} cannot be changed here`)
    if (k === 'linguagem') {
      if (v !== 'simples' && v !== 'tecnica') throw new Error('linguagem: simples or tecnica')
      r.linguagem = v
    } else if (k === 'visibilidade') {
      if (!['tudo', 'setores', 'proprio'].includes(String(v)))
        throw new Error('visibilidade: tudo, setores or proprio')
      r.visibilidade = v
    } else if (k === 'tetoMensal') {
      if (v !== null && (typeof v !== 'number' || v < 0))
        throw new Error('tetoMensal: a number in US$ or null')
      r.tetoMensal = v
    } else if (k === 'fuso') r.fuso = text(v, 60, 'fuso')
    else if (k === 'autonomia') {
      const p = v as { modo?: unknown; teto?: unknown; regras?: unknown }
      if (!p || typeof p !== 'object') throw new Error('autonomia: {modo, teto, regras}')
      for (const m of [p.modo, p.teto])
        if (m !== undefined && !MODES.includes(m as AutonomyMode))
          throw new Error(`modo: one of ${MODES.join(', ')}`)
      r.autonomia = Object.fromEntries(
        Object.entries(p).filter(([c]) => ['modo', 'teto', 'regras'].includes(c)),
      )
    }
  }
  return r
}

export function describeItem(item: ManagementItem, agentName: (id: Id) => string): string {
  const fields = (d: object) =>
    Object.keys(d)
      .map((k) => FIELD_NAME[k] ?? k)
      .join(', ')
  switch (item.tipo) {
    case 'criar_agente':
      return item.dados.funcao
        ? translate('mgmt.item.createAgentRole', { name: item.dados.nome, role: item.dados.funcao })
        : translate('mgmt.item.createAgent', { name: item.dados.nome })
    case 'alterar_agente':
      return translate('mgmt.item.changeAgent', {
        fields: fields(item.dados),
        name: agentName(item.agenteId),
      })
    case 'criar_rotina':
      return translate('mgmt.item.createRoutine', {
        name: item.dados.nome,
        agent: agentName(item.agenteId),
        when: item.dados.quando,
      })
    case 'alterar_ajustes':
      return translate('mgmt.item.changeSettings', { fields: fields(item.dados) })
    case 'convidar_pessoa':
      return translate('mgmt.item.invite', { email: item.dados.email, role: item.dados.cargo })
    case 'alterar_pessoa':
      return translate('mgmt.item.changePerson', { fields: fields(item.dados), name: item.alvo })
    case 'remover_pessoa':
      return translate('mgmt.item.removePerson', { name: item.alvo })
    case 'criar_cargo':
      return translate('mgmt.item.createRole', { name: item.dados.nome })
    case 'alterar_cargo':
      return translate('mgmt.item.changeRole', { fields: fields(item.dados), name: item.alvo })
    case 'apagar_cargo':
      return translate('mgmt.item.deleteRole', { name: item.alvo })
    case 'criar_setor':
      return translate('mgmt.item.createDepartment', { name: item.dados.nome })
    case 'alterar_setor':
      return translate('mgmt.item.changeDepartment', { fields: fields(item.dados), name: item.alvo })
    case 'apagar_setor':
      return translate('mgmt.item.deleteDepartment', { name: item.alvo })
    case 'alterar_cofre':
      return translate('mgmt.item.changeVault', { fields: fields(item.dados), name: item.alvo })
    case 'apagar_cofre':
      return translate('mgmt.item.deleteVault', { name: item.alvo })
    case 'alterar_conexao':
      return item.dados.ligada !== undefined && !item.dados.nome
        ? translate(item.dados.ligada ? 'mgmt.item.turnOnApp' : 'mgmt.item.turnOffApp', { name: item.alvo })
        : translate('mgmt.item.changeApp', { fields: fields(item.dados), name: item.alvo })
    case 'apagar_conexao':
      return translate('mgmt.item.disconnectApp', { name: item.alvo })
    case 'alterar_maquina':
      return translate('mgmt.item.renameMachine', { name: item.alvo, newName: item.dados.nome })
    case 'apagar_maquina':
      return translate('mgmt.item.deleteMachine', { name: item.alvo })
    case 'criar_canal':
      return translate('mgmt.item.createChannel', { name: item.dados.nome })
    case 'alterar_canal':
      return translate('mgmt.item.changeChannel', { fields: fields(item.dados), name: item.alvo })
    case 'apagar_canal':
      return translate('mgmt.item.deleteChannel', { name: item.alvo })
  }
}

export function changeSummary(
  m: Pick<ManagementChange, 'acao' | 'alvoTipo' | 'alvoNome' | 'depois'>,
): string {
  const fields = Object.keys(m.depois)
    .map((k) => FIELD_NAME[k] ?? k)
    .join(', ')
  const target = `${TARGET_NAME[m.alvoTipo] ?? ''} ${m.alvoNome}`.trim()
  if (m.acao === 'criar') {
    if (m.alvoTipo === 'convite') return translate('mgmt.summary.invited', { name: m.alvoNome })
    return translate('mgmt.summary.created', { target: target })
  }
  if (m.acao === 'apagar')
    return m.alvoTipo === 'pessoa'
      ? translate('mgmt.summary.removedPerson', { name: m.alvoNome })
      : translate('mgmt.summary.deleted', { target: target })
  if (m.acao === 'desfazer') return translate('mgmt.summary.undid', { fields: fields, name: m.alvoNome })
  if (m.alvoTipo === 'workspace') return translate('mgmt.summary.changedWorkspace', { fields: fields })
  return translate('mgmt.summary.changed', { fields: fields, name: m.alvoNome })
}

export const FIELD_NAME: Record<string, string> = translatedRecord({
  nome: 'mgmt.field.nome',
  funcao: 'mgmt.field.funcao',
  instrucoes: 'mgmt.field.instrucoes',
  cor: 'mgmt.field.cor',
  provedor: 'mgmt.field.provedor',
  modelo: 'mgmt.field.modelo',
  esforco: 'mgmt.field.esforco',
  setorId: 'mgmt.field.setorId',
  responsavelId: 'mgmt.field.responsavelId',
  acessos: 'mgmt.field.acessos',
  autonomia: 'mgmt.field.autonomia',
  pausado: 'mgmt.field.pausado',
  limiteMensal: 'mgmt.field.limiteMensal',
  linguagem: 'mgmt.field.linguagem',
  tetoMensal: 'mgmt.field.tetoMensal',
  visibilidade: 'mgmt.field.visibilidade',
  fuso: 'mgmt.field.fuso',
  instrucao: 'mgmt.field.instrucao',
  quando: 'mgmt.field.quando',
  maquinaId: 'mgmt.field.maquinaId',
  cargo: 'mgmt.field.cargo',
  cargos: 'mgmt.field.cargos',
  setores: 'mgmt.field.setores',
  escopo: 'mgmt.field.escopo',
  permissoes: 'mgmt.field.permissoes',
  descricao: 'mgmt.field.descricao',
  substitutoId: 'mgmt.field.substitutoId',
  agentes: 'mgmt.field.agentes',
  expiraEm: 'mgmt.field.expiraEm',
  entram: 'mgmt.field.entram',
  saem: 'mgmt.field.saem',
  ligada: 'mgmt.field.ligada',
  email: 'mgmt.field.email',
})

const ids = (v: unknown, field: string): Id[] => {
  if (!Array.isArray(v)) throw new Error(`${field}: a list`)
  return [...new Set(v.map((x) => text(x, 60, field)))].slice(0, 200)
}

export function clearPersonData(d: Record<string, unknown>): PersonData {
  const r: PersonData = {}
  for (const [k, v] of Object.entries(d)) {
    if (v === undefined) continue
    if (k === 'cargo') {
      const role = typeof v === 'string' ? englishRole(v) : v
      if (role !== 'admin' && role !== 'member')
        throw new Error('cargo: admin or member (the owner role can only be changed on screen, by an owner)')
      r.cargo = role
    } else if (k === 'cargos') r.cargos = ids(v, 'cargos')
    else if (k === 'setores') r.setores = ids(v, 'setores')
    else if (k === 'escopo') {
      if (v !== null && !['tudo', 'setores', 'proprio'].includes(String(v)))
        throw new Error('escopo: tudo, setores, proprio or null (the workspace default)')
      r.escopo = v as Scope | null
    } else throw new Error(`the field ${k} of a person cannot be changed here`)
  }
  return r
}

export function clearRoleData(d: Record<string, unknown>): RoleData {
  const r: RoleData = {}
  for (const [k, v] of Object.entries(d)) {
    if (v === undefined) continue
    if (k === 'nome') {
      const n = text(v, 40, 'nome')
      if (!n) throw new Error('empty name')
      if (['dono', 'owner', 'admin', 'membro', 'member', 'todos'].includes(n.toLowerCase()))
        throw new Error(`${n} is a system role; choose another name`)
      r.nome = n
    } else if (k === 'cor') {
      if (!(BROTO_COLORS as readonly string[]).includes(String(v)))
        throw new Error(`cor: one of ${BROTO_COLORS.join(', ')}`)
      r.cor = String(v)
    } else if (k === 'descricao') r.descricao = text(v, 200, 'descricao')
    else if (k === 'permissoes') {
      const list = ids(v, 'permissoes')
      const wrong = list.filter((x) => !(ALL_PERMISSIONS as string[]).includes(x))
      if (wrong.length)
        throw new Error(`unknown permissions: ${wrong.join(', ')}. Valid: ${ALL_PERMISSIONS.join(', ')}`)
      r.permissoes = list as Permission[]
    } else throw new Error(`the field ${k} of a role cannot be changed here`)
  }
  return r
}

export function clearDepartmentData(d: Record<string, unknown>): DepartmentData {
  const r: DepartmentData = {}
  for (const [k, v] of Object.entries(d)) {
    if (v === undefined) continue
    if (k === 'nome') {
      const n = text(v, 40, 'nome')
      if (!n) throw new Error('empty name')
      r.nome = n
    } else if (k === 'cor') {
      if (!(BROTO_COLORS as readonly string[]).includes(String(v)))
        throw new Error(`cor: one of ${BROTO_COLORS.join(', ')}`)
      r.cor = String(v)
    } else if (k === 'responsavelId' || k === 'substitutoId')
      r[k] = v === null || v === '' ? null : text(v, 60, k)
    else if (k === 'autonomia') {
      const p = v as { modo?: unknown; regras?: unknown }
      if (!p || typeof p !== 'object') throw new Error('autonomia: {modo, regras}')
      if (p.modo !== null && p.modo !== undefined && !MODES.includes(p.modo as AutonomyMode))
        throw new Error(`modo: one of ${MODES.join(', ')}, or null to inherit`)
      r.autonomia = {
        ...('modo' in p ? { modo: (p.modo as AutonomyMode | null) ?? null } : {}),
        ...(Array.isArray(p.regras) ? { regras: p.regras } : {}),
      } as Partial<AutonomyPolicy>
    } else throw new Error(`the field ${k} of a department cannot be changed here`)
  }
  return r
}

export function clearVaultData(d: Record<string, unknown>): VaultData {
  const r: VaultData = {}
  for (const [k, v] of Object.entries(d)) {
    if (v === undefined) continue
    if (k === 'nome') {
      const n = text(v, 80, 'nome')
      if (!n) throw new Error('empty name')
      r.nome = n
    } else if (k === 'descricao') r.descricao = text(v, 500, 'descricao')
    else if (k === 'agentes') r.agentes = v === null ? null : ids(v, 'agentes')
    else if (k === 'expiraEm') {
      if (v !== null && (typeof v !== 'number' || v < 0)) throw new Error('expiraEm: a date in ms or null')
      r.expiraEm = v as number | null
    } else if (['valor', 'senha', 'token', 'usuario', 'site'].includes(k))
      throw new Error('the value, login and site of a vault item can only be changed on screen, by a person')
    else throw new Error(`the field ${k} of a vault item cannot be changed here`)
  }
  return r
}

export function readableValue(v: unknown): string {
  if (v === null || v === undefined) return '—'
  if (typeof v === 'boolean') return v ? translate('mgmt.yes') : translate('mgmt.no')
  if (typeof v === 'string') return v.length > 240 ? `${v.slice(0, 240)}…` : v || '—'
  return JSON.stringify(v).slice(0, 240)
}
