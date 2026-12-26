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
  WorkspaceLanguage,
} from '@broto/types'
import type { Context, Hono } from 'hono'
import type { Cipher } from '../cipher'
import type { Clocks } from '../clocks'
import type { CloudProvider } from '../cloud'
import type { DiskLock } from '../diskLock'
import type { Sender } from '../email'
import type { Central } from '../events'
import type { GithubApp } from '../githubApp'
import type { GoogleCalendar } from '../googleCalendar'
import type { readDisk } from '../health'
import type { Limitador, TotpBlock } from '../limit'
import type { LinkPreviews } from '../linkPreview'
import type { LocalVoice } from '../localVoice'
import type { LoginsClaude } from '../loginClaude'
import type { CentralMachines } from '../machines'
import type { ErrorLog, Log, Metricas } from '../observability'
import type { PasswordRequests } from '../recoverPassword'
import type { TelegramBridge } from '../telegram'
import type { Updater } from '../update'
import type { ChosenEngine } from '../voice'
import type { PushNotice, Subscription } from '../webpush'
import type { createPermissions } from './permissions'
import type { Vars } from './request'

export type Roteador = Hono<{ Variables: Vars }>

export type Permissions = ReturnType<typeof createPermissions>

export interface RouteContext extends Permissions {
  app: Roteador
  w: Roteador
  cfg: Config
  db: Db
  cifra: Cipher
  log: Log
  erros: ErrorLog
  avisa: (ws: Id, a: Notice) => void
  motor: Motor
  eu: (c: Context) => Person
  buscaAuditoria: typeof fetch
  empurraPush: (devices: Subscription[], notice: PushNotice, language: WorkspaceLanguage) => Promise<number>
  enviador: Sender | null
  chaves: Map<string, string>
  carregaChaves: (ws: Id) => Promise<void>
  ambiente: Record<string, string | undefined>
  voz: {
    local: LocalVoice
    situacao: (ws: Workspace) => VoiceSituation
    motorDoWs: (ws: Workspace) => ChosenEngine | null
    transcreve: (ws: Workspace, audio: Uint8Array, mime: string, context?: string) => Promise<string | null>
  }
  telegram: TelegramBridge
  ganchosGestao: GanchosGestao
  precoDe: (ws: Workspace) => (agentId: Id, input: number, output: number) => number
  donoDe: (agentId: Id) => Id | null
  validaOrganizacao: (ws: Workspace, before: Agent, m: Partial<Agent>) => void
  buscaGithub: typeof fetch | undefined
  tokenGithub: (ws: Id) => Promise<string | null>
  maquinas: CentralMachines
  nuvens: CloudProvider[]
  apps: Apps
  liga: (connection: Connection, personId: Id) => Promise<{ conexao: Connection; entrar: string | null }>
  githubApp: GithubApp
  relogios: Clocks
  loginsClaude: LoginsClaude
  buscaLocal: typeof fetch | undefined
  txt: ((name: string) => Promise<string[][]>) | undefined
  central: Central
  avisoRotinaGithub: (r: Routine, repo: string) => string
  disco: typeof readDisk | undefined
  travaDeDisco: DiskLock
  agendaGoogle: GoogleCalendar | undefined
  seguro: boolean
  ipDe: (c: Context) => string
  previas: LinkPreviews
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
  atualizador: Updater
  porIp: Limitador
  porConta: Limitador
  porVerPareamento: Limitador
  totp: TotpBlock
  pedidosDeSenha: PasswordRequests
  metricas: Metricas
  entregaGithub: (ws: Id, e: GithubEvent) => void
  ligaFerramentasGithub: (ws: Id, who: Id) => void
}

export type Area = (ctx: RouteContext) => unknown
