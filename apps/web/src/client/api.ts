import type {
  Agent,
  Approval,
  Connection,
  ConnectionHeader,
  Conversation,
  Delivery,
  Department,
  InboxItem,
  Machine,
  Message,
  OutsideItem,
  Permission,
  Person,
  PROVIDERS,
  Proposal,
  Provider,
  Role,
  Routine,
  Run,
  ScheduledMessage,
  Scope,
  Skill,
  TeamPackage,
  TeamPlanItem,
  TeamRole,
  TOOL_GROUPS,
  Workspace,
} from '@broto/types'
import { translate } from '@broto/types'
import { apiAccount } from './requests/account'
import { apiAdministration } from './requests/administration'
import { apiConversations } from './requests/conversations'
import { apiWork } from './requests/work'

export class ApiError extends Error {
  constructor(
    readonly status: number,
    msg: string,
    readonly dados?: Record<string, unknown>,
    readonly espera?: number,
  ) {
    super(msg)
  }
}

export interface PasswordChanged {
  ok: true
  tokensApagados?: number
  tokensMantidos?: number
}

export function decisionError(
  e: unknown,
  reload: () => unknown,
  defaultValue = translate('client.decisionFailed'),
) {
  if (e instanceof ApiError && e.status === 409) {
    reload()
    return e.message
  }
  return defaultValue
}

export type GithubAppState = {
  estado: 'nao_criado' | 'criado' | 'instalado' | 'erro'
  podeConectar: boolean
  motivo: string | null
  app: { id: number; slug: string } | null
  instalacao: { id: number; conta: string } | null
  erro: string | null
}

export const FULL_DISK_EVENT = 'broto:disco-cheio'

export type DiskState = { travado: boolean; livre: number | null; destravaCom?: number }

export function notifyFullDisk(disk: unknown) {
  const d = (disk ?? {}) as Partial<DiskState>
  window.dispatchEvent(
    new CustomEvent<DiskState>(FULL_DISK_EVENT, {
      detail: {
        travado: true,
        livre: typeof d.livre === 'number' ? d.livre : null,
        ...(d.destravaCom ? { destravaCom: d.destravaCom } : {}),
      },
    }),
  )
}

export async function pede<T>(method: string, path: string, body?: unknown): Promise<T> {
  const r = await fetch(`/api${path}`, {
    method: method,
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    credentials: 'same-origin',
  })
  const data = r.headers.get('content-type')?.includes('json') ? await r.json() : await r.text()
  if (!r.ok) {
    if (r.status === 507) notifyFullDisk((data as { disco?: unknown })?.disco)
    const wait = Number(r.headers.get('retry-after'))
    throw new ApiError(
      r.status,
      (data as { erro?: string })?.erro ?? translate('client.requestFailed'),
      typeof data === 'object' && data ? (data as Record<string, unknown>) : undefined,
      Number.isFinite(wait) && wait > 0 ? wait : undefined,
    )
  }
  return data as T
}

export type WsWithRole = Workspace & { cargo: Role }
export interface Account {
  pessoa: Person | null
  workspaces?: WsWithRole[]
  primeiroAcesso?: boolean
  semHttps?: boolean
}
export interface Member {
  id: string
  nome: string
  email: string
  cargo: Role
  cargos: string[]
  setores: string[]
  escopo: Scope | null
}
export interface MyUsage {
  gasto: number
  pedidos: number
  limite: number | null
  origem: 'pessoa' | 'cargo' | 'padrao' | 'dono'
  noLimite: 'parar' | 'avisar'
}
export interface PersonUsage {
  pessoaId: string
  pedidos: number
  gasto: number
  gastoMes: number
  agentes: { agenteId: string; pedidos: number }[]
  limite: number | null
  origem: MyUsage['origem']
  cuidaDe: string[]
  criou: number
}
export interface TeamUsage {
  desde: number
  todos: boolean
  pessoas: PersonUsage[]
  agora: {
    id: string
    agenteId: string
    pessoaId: string | null
    titulo: string
    estado: Run['estado']
    conversaId: string | null
    desde: number
  }[]
}
export interface TeamMap {
  canais: { id: string; nome: string; agentes: string[] }[]
  ajudas: { de: string; para: string; vezes: number }[]
}
export type BatchChange = { id: string } & Partial<
  Pick<Agent, 'setorId' | 'responsavelId' | 'respondeA' | 'provedor' | 'modelo' | 'pausado'>
>
export interface Inbox {
  itens: InboxItem[]
  vistaEm: number
}
export interface SummaryItem {
  chave: string
  tipo: InboxItem['tipo']
  titulo: string
  autor: string
  em: number
}
export interface RollbackSummary {
  mostrar: boolean
  fora: number
  grupos: { esperando: SummaryItem[]; falhou: SummaryItem[]; feito: SummaryItem[] }
  total: number
}
export interface Panel {
  workspace: Workspace
  cargo: Role
  membros: Member[]
  permissoes: Permission[]
  escopo: Scope
  setores: Department[]
  cargosTime: TeamRole[]
  meuUso: MyUsage
  agentes: Agent[]
  conversas: Conversation[]
  aprovacoes: Approval[]
  propostas: Proposal[]
  habilidades: Skill[]
  conexoes: Connection[]
  integracoes?: { id: string; nome: string }[]
  maquinas: Machine[]
  provedores: typeof PROVIDERS
  grupos: typeof TOOL_GROUPS
}
export type Scheduled = ScheduledMessage & { onde: string }
export type RoutineDetail = Routine & { descricao: string; aviso?: string }
export interface TeamPreview {
  de: 'broto' | 'bundle'
  origem: { app: string; ref: string; nome: string }
  pacote: TeamPackage
  itens: TeamPlanItem[]
  deFora: OutsideItem[]
  cerebro: { provedor: Provider; modelo: string }
}
export interface Start {
  aprovacoes: Approval[]
  ativas: Run[]
  entregas: Delivery[]
  rotinas: RoutineDetail[]
}
export interface Providers {
  segredos: { nome: string; guardado: boolean; noAmbiente: boolean }[]
  ollama: { url: string; ligado: boolean; modelos: string[] }
  claudeCode: { instalado: boolean }
}
export interface NewConnection {
  app: string
  nome?: string
  transporte?: Connection['transporte']
  url?: string
  args?: string[]
  autenticacao?: Connection['autenticacao'] | 'automatico'
  cabecalhos?: ConnectionHeader[]
  token?: string
  modoToken?: string
  email?: string
  clienteId?: string
  clienteSegredo?: string
  agentes?: string[]
}
export interface ServerOccupancy {
  partes: { id: string; nome: string; bytes: number }[]
  copiasAntigas: number
  completo: boolean
  disco: { livre: number; total: number } | null
}
export interface Call {
  conexao: Connection
  entrar: string | null
}
export interface DayUsage {
  dia: string
  agenteId: string
  execucoes: number
  entrada: number
  saida: number
}
export type SkillData = Pick<Skill, 'nome' | 'titulo' | 'descricao' | 'instrucao' | 'agenteId'>
export interface FileEntry {
  nome: string
  pasta: boolean
  tamanho: number
}

export const w = (ws: string, rest = '') => `/w/${ws}${rest}`

export interface Clouds {
  publico: boolean
  provedores: {
    id: string
    nome: string
    chave: string
    regioes: { id: string; nome: string }[]
    tamanhos: { id: string; nome: string }[]
    temChave: boolean
  }[]
}

export interface MessageFinding {
  id: string
  conversaId: string
  threadId: string | null
  autorTipo: Message['autorTipo']
  autorId: string | null
  criadoEm: number
  trecho: string
}

export interface LinkPreview {
  url: string
  site: string
  titulo: string
  descricao?: string
}

export const api = {
  ...apiAccount,
  ...apiConversations,
  ...apiWork,
  ...apiAdministration,
}

export type ScreenUsageSummary = {
  conversaId: string | null
  conversaTitulo?: string
  agenteId: string
  em: number
  acoes: number
}
export type ScreenUsage = {
  agora: number
  janelaMs: number
  atual: ScreenUsageSummary | null
  ultimo: ScreenUsageSummary | null
  recentes: ScreenUsageSummary[]
}
