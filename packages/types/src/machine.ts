import type { SearchOptions } from './code'
import type { Id } from './id'

export const PROTOCOL_VERSION = 1

export type Order =
  | {
      tipo: 'exec'
      agente: Id
      comando: string
      env?: Record<string, string>
      segundos?: number
      maxSaidaKb?: number
    }
  | { tipo: 'tela'; agente: Id; conversa?: Id }
  | { tipo: 'miniatura'; agente: Id; largura?: number }
  | {
      tipo: 'mouse'
      agente: Id
      conversa?: Id
      acao: 'clicar' | 'duplo' | 'direito' | 'mover' | 'rolar' | 'arrastar'
      x?: number
      y?: number
      ate?: { x: number; y: number }
      direcao?: 'cima' | 'baixo' | 'esquerda' | 'direita'
      quantidade?: number
    }
  | { tipo: 'teclado'; agente: Id; conversa?: Id; texto?: string; teclas?: string }
  | { tipo: 'navegador'; agente: Id; conversa?: Id; url: string; network?: MachineNetwork }
  | { tipo: 'navegador-fecha'; agente: Id }
  | ({ tipo: 'pagina'; agente: Id; conversa?: Id; network?: MachineNetwork } & (
      | { acao: 'ler' }
      | { acao: 'clicar'; alvo: string }
      | {
          acao: 'preencher'
          alvo: string
          texto: string
          enviar?: boolean
          campo?: 'senha' | 'usuario'
          site?: string
        }
    ))
  | { tipo: 'desliga-tela'; agente: Id }
  | ({ tipo: 'retratos'; agente: Id } & (
      | { acao: 'listar' }
      | { acao: 'mudancas'; id: string }
      | { acao: 'voltar'; id: string }
      | { acao: 'apagar' }
    ))
  | { tipo: 'baixados'; agente: Id }
  | { tipo: 'baixado'; agente: Id; nome: string }
  | { tipo: 'uso-tela'; agente: Id }
  | ({ tipo: 'processo'; agente: Id } & (
      | {
          acao: 'iniciar'
          comando: string
          nome?: string
          env?: Record<string, string>
          segredos?: string[]
          github?: boolean
        }
      | { acao: 'ver'; id: string; linhas?: number }
      | { acao: 'parar'; id: string }
      | { acao: 'listar' }
    ))
  | ({ tipo: 'arquivo'; agente: Id } & (
      | { acao: 'listar'; caminho: string }
      | { acao: 'ler'; caminho: string }
      | { acao: 'escrever'; caminho: string; base64: string }
      | { acao: 'existe'; caminho: string }
      | ({ acao: 'buscar'; caminho: string } & SearchOptions)
      | { acao: 'achar'; caminho: string; padrao: string }
    ))
  | { tipo: 'saude' }
  | { tipo: 'reinicia' }

export interface DownloadedFile {
  nome: string
  tamanho: number
  em: number
}

export type DownloadedFilesResponse = { arquivos: DownloadedFile[] }
export type DownloadedFileResponse = DownloadedFile & { base64: string }

export interface HealthResponse {
  carga: number
  memoriaUsadaMb: number
  memoriaMb: number
  disco: { usadoGb: number; totalGb: number } | null
  ligadaHa: number
  telas: number
}

export interface RegisteredOrder {
  em: number
  agenteId: Id | null
  tipo: Order['tipo']
  resumo: string
  ok: boolean
  erro: string | null
  ms: number
}

export const PAGE_LABEL_CHARS = 80
export const PAGE_VALUE_CHARS = 200
export const PAGE_TEXT_CHARS = 15_000

export interface PageResponse {
  feito: string
  pagina: {
    url: string
    titulo: string
    texto: string
    links: { texto: string; href: string }[]
    campos: { tipo: string; nome: string; rotulo: string; valor?: string }[]
    naTela?: string[]
    naTelaCortada?: boolean
    naTelaIlegivel?: boolean
  }
}

export interface ExecResponse {
  saida: string
  codigo: number
  estouro?: 'tempo' | 'saida'
  retrato?: string
}
export interface ScreenResponse {
  png: string
  largura: number
  altura: number
}

export type ThumbnailResponse = { jpg: string; largura: number; altura: number } | null

export const MAC_PERMISSIONS = ['acessibilidade', 'tela'] as const
export type MacPermission = (typeof MAC_PERMISSIONS)[number]

export type OfServer =
  | { t: 'pede'; id: string; ordem: Order; nomeAgente?: string }
  | { t: 'abre-tela'; sessao: string; agente: Id; somenteVer: boolean }
  | { t: 'fecha-tela'; sessao: string }
  | { t: 'tchau'; motivo: string }
  | { t: 'pong'; n: number }

export type OfMachine =
  | { t: 'ola'; versao: number; sistema: NonNullable<Machine['sistema']> }
  | { t: 'resposta'; id: string; ok: boolean; dados?: unknown; erro?: string; permissao?: MacPermission }
  | { t: 'tela-fechou'; sessao: string }
  | { t: 'ping'; n: number }

export interface Machine {
  id: Id
  workspaceId: Id
  nome: string
  tipo: 'server' | 'docker' | 'connected' | 'cloud'
  estado: 'new' | 'connected' | 'disconnected' | 'error'
  sistema: {
    so: string
    host: string
    cpus: number
    memoriaMb: number
    tela: boolean
    navegador: boolean
    versao: string
    programas?: string[]
  } | null
  ultimoSinal: number | null
  saiuSemAviso: boolean
  erro: string | null
  nuvem: MachineCloud | null
  criadoEm: number
}

export interface MachineCloud {
  provedor: 'digitalocean' | 'hetzner'
  idExterno: string
  regiao: string
  tamanho: string
  ip: string | null
}

export interface ScreenReturn {
  pessoaId: Id | null
  em: number
}

export interface ScreenState {
  maquinaId: Id
  agenteId: Id
  assumidaPor: Id | null
  assistindo: number
  devolucao?: ScreenReturn | null
}

export interface SeenScreenUsage {
  conversaId: Id | null
  conversaTitulo?: string
  agenteId: Id
  em: number
  acoes: number
}

export interface SeenScreenUsages {
  agora: number
  janelaMs: number
  atual: SeenScreenUsage | null
  ultimo: SeenScreenUsage | null
  recentes: SeenScreenUsage[]
}

export interface MachineNetwork {
  exceptions: string[]
}
