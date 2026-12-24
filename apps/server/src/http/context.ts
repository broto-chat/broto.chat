import type { Config } from '@broto/config'
import type { Db } from '@broto/db'
import type { Apps, GanchosGestao, Motor } from '@broto/engine'
import type {
  Agent,
  Connection,
  GithubEvent,
  Id,
  limitOf,
  Notice,
  Person,
  PersonLimits,
  Routine,
  VoiceSituation,
  Workspace,
} from '@broto/types'
import type { Context, Hono } from 'hono'
import type { AgendaGoogle } from '../agendaGoogle'
import type { Atualizador } from '../atualizacao'
import type { Cifra } from '../cifra'
import type { Enviador } from '../email'
import type { Central } from '../eventos'
import type { GithubApp } from '../githubApp'
import type { BloqueioTotp, Limitador } from '../limite'
import type { LoginsClaude } from '../loginClaude'
import type { CentralMaquinas } from '../maquinas'
import type { ProvedorNuvem } from '../nuvem'
import type { Log, Metricas, RegistroErros } from '../observabilidade'
import type { PreviasDeLink } from '../previaLink'
import type { PedidosDeSenha } from '../recuperaSenha'
import type { Relogios } from '../relogios'
import type { lerDisco } from '../saude'
import type { PonteTelegram } from '../telegram'
import type { TravaDeDisco } from '../travaDeDisco'
import type { MotorEscolhido } from '../voz'
import type { VozLocal } from '../vozLocal'
import type { AvisoPush, Inscricao } from '../webpush'
import type { createPermissions } from './permissions'
import type { Vars } from './request'

export type Roteador = Hono<{ Variables: Vars }>

export type Permissions = ReturnType<typeof createPermissions>

export interface RouteContext extends Permissions {
  app: Roteador
  w: Roteador
  cfg: Config
  db: Db
  cifra: Cifra
  log: Log
  erros: RegistroErros
  avisa: (ws: Id, a: Notice) => void
  motor: Motor
  eu: (c: Context) => Person
  buscaAuditoria: typeof fetch
  empurraPush: (devices: Inscricao[], notice: AvisoPush) => Promise<number>
  enviador: Enviador | null
  chaves: Map<string, string>
  carregaChaves: (ws: Id) => Promise<void>
  ambiente: Record<string, string | undefined>
  voz: {
    local: VozLocal
    situacao: (ws: Workspace) => VoiceSituation
    motorDoWs: (ws: Workspace) => MotorEscolhido | null
    transcreve: (ws: Workspace, audio: Uint8Array, mime: string, context?: string) => Promise<string | null>
  }
  telegram: PonteTelegram
  ganchosGestao: GanchosGestao
  precoDe: (ws: Workspace) => (agentId: Id, input: number, output: number) => number
  donoDe: (agentId: Id) => Id | null
  validaOrganizacao: (ws: Workspace, before: Agent, m: Partial<Agent>) => void
  buscaGithub: typeof fetch | undefined
  tokenGithub: (ws: Id) => Promise<string | null>
  maquinas: CentralMaquinas
  nuvens: ProvedorNuvem[]
  apps: Apps
  liga: (connection: Connection) => Promise<{ conexao: Connection; entrar: string | null }>
  githubApp: GithubApp
  relogios: Relogios
  loginsClaude: LoginsClaude
  buscaLocal: typeof fetch | undefined
  txt: ((name: string) => Promise<string[][]>) | undefined
  central: Central
  avisoRotinaGithub: (r: Routine, repo: string) => string
  disco: typeof lerDisco | undefined
  travaDeDisco: TravaDeDisco
  agendaGoogle: AgendaGoogle | undefined
  seguro: boolean
  ipDe: (c: Context) => string
  previas: PreviasDeLink
  usoDaPessoa: (
    ws: Workspace,
    personId: Id,
  ) => {
    gasto: number
    pedidos: number
    limite: number | null
    origem: ReturnType<typeof limitOf>['origem']
    noLimite: PersonLimits['noLimite']
  }
  porTokenIp: Limitador
  doApp: (c: Context) => void
  dirMaquina: string
  atualizador: Atualizador
  porIp: Limitador
  porConta: Limitador
  porVerPareamento: Limitador
  totp: BloqueioTotp
  pedidosDeSenha: PedidosDeSenha
  metricas: Metricas
  entregaGithub: (ws: Id, e: GithubEvent) => void
  ligaFerramentasGithub: (ws: Id, who: Id) => void
}

export type Area = (ctx: RouteContext) => unknown
