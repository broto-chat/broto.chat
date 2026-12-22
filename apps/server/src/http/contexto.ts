import type { Config } from '@broto/config'
import type { Banco } from '@broto/db'
import type { Apps, GanchosGestao, Motor } from '@broto/motor'
import type {
  Agente,
  Aviso,
  Conexao,
  EventoGithub,
  Id,
  Idioma,
  LimitesPessoa,
  limiteDe,
  Pessoa,
  Rotina,
  SituacaoVoz,
  Workspace,
} from '@broto/tipos'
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
import type { Vars } from './pedido'
import type { criaPermissoes } from './permissoes'

export type Roteador = Hono<{ Variables: Vars }>

export type Permissoes = ReturnType<typeof criaPermissoes>

export interface Contexto extends Permissoes {
  app: Roteador
  w: Roteador
  cfg: Config
  db: Banco
  cifra: Cifra
  log: Log
  erros: RegistroErros
  avisa: (ws: Id, a: Aviso) => void
  motor: Motor
  eu: (c: Context) => Pessoa
  buscaAuditoria: typeof fetch
  empurraPush: (aparelhos: Inscricao[], aviso: AvisoPush, idioma?: Idioma) => Promise<number>
  enviador: Enviador | null
  chaves: Map<string, string>
  carregaChaves: (ws: Id) => Promise<void>
  ambiente: Record<string, string | undefined>
  voz: {
    local: VozLocal
    situacao: (ws: Workspace) => SituacaoVoz
    motorDoWs: (ws: Workspace) => MotorEscolhido | null
    transcreve: (ws: Workspace, audio: Uint8Array, mime: string, contexto?: string) => Promise<string | null>
  }
  telegram: PonteTelegram
  ganchosGestao: GanchosGestao
  precoDe: (ws: Workspace) => (agenteId: Id, entrada: number, saida: number) => number
  donoDe: (agenteId: Id) => Id | null
  validaOrganizacao: (ws: Workspace, antes: Agente, m: Partial<Agente>) => void
  buscaGithub: typeof fetch | undefined
  tokenGithub: (ws: Id) => Promise<string | null>
  maquinas: CentralMaquinas
  nuvens: ProvedorNuvem[]
  apps: Apps
  liga: (conexao: Conexao) => Promise<{ conexao: Conexao; entrar: string | null }>
  githubApp: GithubApp
  relogios: Relogios
  loginsClaude: LoginsClaude
  buscaLocal: typeof fetch | undefined
  txt: ((nome: string) => Promise<string[][]>) | undefined
  central: Central
  avisoRotinaGithub: (r: Rotina, repo: string) => string
  disco: typeof lerDisco | undefined
  travaDeDisco: TravaDeDisco
  agendaGoogle: AgendaGoogle | undefined
  seguro: boolean
  ipDe: (c: Context) => string
  previas: PreviasDeLink
  usoDaPessoa: (
    ws: Workspace,
    pessoaId: Id,
  ) => {
    gasto: number
    pedidos: number
    limite: number | null
    origem: ReturnType<typeof limiteDe>['origem']
    noLimite: LimitesPessoa['noLimite']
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
  entregaGithub: (ws: Id, e: EventoGithub) => void
  ligaFerramentasGithub: (ws: Id, quem: Id) => void
}

export type Area = (ctx: Contexto) => unknown
