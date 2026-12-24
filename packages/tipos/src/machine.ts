import type { OpcoesBusca } from './codigo'
import type { Id } from './id'

export const VERSAO_PROTOCOLO = 1

export type Ordem =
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
  | { tipo: 'navegador'; agente: Id; conversa?: Id; url: string }
  | { tipo: 'navegador-fecha'; agente: Id }
  | ({ tipo: 'pagina'; agente: Id; conversa?: Id } & (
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
      | ({ acao: 'buscar'; caminho: string } & OpcoesBusca)
      | { acao: 'achar'; caminho: string; padrao: string }
    ))
  | { tipo: 'saude' }
  | { tipo: 'reinicia' }

export interface ArquivoBaixado {
  nome: string
  tamanho: number
  em: number
}

export type RespostaBaixados = { arquivos: ArquivoBaixado[] }
export type RespostaBaixado = ArquivoBaixado & { base64: string }

export interface RespostaSaude {
  carga: number
  memoriaUsadaMb: number
  memoriaMb: number
  disco: { usadoGb: number; totalGb: number } | null
  ligadaHa: number
  telas: number
}

export interface OrdemRegistrada {
  em: number
  agenteId: Id | null
  tipo: Ordem['tipo']
  resumo: string
  ok: boolean
  erro: string | null
  ms: number
}

export interface RespostaPagina {
  feito: string
  pagina: {
    url: string
    titulo: string
    texto: string
    links: { texto: string; href: string }[]
    campos: { tipo: string; nome: string; rotulo: string; valor?: string }[]
  }
}

export interface RespostaExec {
  saida: string
  codigo: number
  estouro?: 'tempo' | 'saida'
  retrato?: string
}
export interface RespostaTela {
  png: string
  largura: number
  altura: number
}

export type RespostaMiniatura = { jpg: string; largura: number; altura: number } | null

export type DoServidor =
  | { t: 'pede'; id: string; ordem: Ordem; nomeAgente?: string }
  | { t: 'abre-tela'; sessao: string; agente: Id; somenteVer: boolean }
  | { t: 'fecha-tela'; sessao: string }
  | { t: 'tchau'; motivo: string }
  | { t: 'pong'; n: number }

export type DaMaquina =
  | { t: 'ola'; versao: number; sistema: NonNullable<Maquina['sistema']> }
  | { t: 'resposta'; id: string; ok: boolean; dados?: unknown; erro?: string }
  | { t: 'tela-fechou'; sessao: string }
  | { t: 'ping'; n: number }

export interface Maquina {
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
  nuvem: NuvemDaMaquina | null
  criadoEm: number
}

export interface NuvemDaMaquina {
  provedor: 'digitalocean' | 'hetzner'
  idExterno: string
  regiao: string
  tamanho: string
  ip: string | null
}

export interface DevolucaoTela {
  pessoaId: Id | null
  em: number
}

export interface EstadoTela {
  maquinaId: Id
  agenteId: Id
  assumidaPor: Id | null
  assistindo: number
  devolucao?: DevolucaoTela | null
}

export interface UsoDaTelaVisto {
  conversaId: Id | null
  conversaTitulo?: string
  agenteId: Id
  em: number
  acoes: number
}

export interface UsosDaTelaVistos {
  agora: number
  janelaMs: number
  atual: UsoDaTelaVisto | null
  ultimo: UsoDaTelaVisto | null
  recentes: UsoDaTelaVisto[]
}
