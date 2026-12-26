export type AppMode = 'local' | 'servidor' | 'nuvem'
export type AppScope =
  { tipo: 'local' } | { tipo: 'tailscale' } | { tipo: 'funnel' } | { tipo: 'endereco'; endereco: string }

export const REFUSED_TOKEN_EXIT = 77

export interface ComputerState {
  plataforma: 'darwin' | 'win32' | 'linux'
  versao: string
  build?: { commit: string; data: string }
  nome: string
  modo: AppMode
  endereco: string
  servidor: { rodando: boolean; porta: number | null; publico: string; registro: string } | null
  permissoes: { id: string; nome: string; para: string; estado: 'sim' | 'nao' | 'talvez'; dica?: string }[]
  pendencias: number
  alcance: AppScope
  tailscale: { instalado: boolean; ligado: boolean; nome: string | null; download: string }
  abreAoLigar: boolean
  copias: {
    ligadas: boolean
    hora: number
    ultima: number | null
    outraPasta: string | null
    lista: { nome: string; caminho: string; em: number; bytes: number }[]
  }
  atualizacao: {
    automatica: boolean
    canal?: 'estavel' | 'beta'
    ultimaVerificacao: number | null
    disponivel: string | null
    recusadas?: string[]
    desfeita?: { de: string; para: string; em: number; avisada: boolean } | null
    baixando?: { versao: string; feitos: number; total: number } | null
  }
  naoDormir: boolean
  acordado: boolean
  notch?: {
    disponivel: boolean
    temNotch: boolean
    ligado: boolean
    telas: { id: number; nome: string; principal: boolean }[]
    escolhidas: number[] | null
    tamanho?: NotchSize
    semChamada?: string[]
  }
  maquinas: {
    servidor: string
    workspaceId: string
    workspaceNome: string
    maquinaId: string
    ligada: boolean
    conectada: boolean
    recusada?: boolean
  }[]
  emUso: { workspaceId: string; agente: string; acao: string; em: number }[]
  ferramentas: { nome: string; caminho: string | null }[]
  pastas: { dados: string | null; registros: string; copias: string; agentes: string }
  atividade: {
    em: number
    tipo: 'app' | 'uso' | 'servidor' | 'copia' | 'atualizacao' | 'erro'
    texto: string
    agente?: string
    workspaceId?: string
  }[]
}

export interface AppSettings {
  abreAoLigar?: boolean
  naoDormir?: boolean
  notch?: boolean
  notchTelas?: number[] | null
  notchTamanho?: NotchSize
  appsSemChamada?: string[]
  copias?: { ligadas?: boolean; hora?: number }
  atualizacao?: { automatica?: boolean; canal?: 'estavel' | 'beta'; desfeitaAvisada?: boolean }
}

export interface AppServers {
  atual: string | null
  lista: string[]
}

export interface AppBridge {
  plataforma: string
  marca(n: number): void
  servidor?: {
    lista(): Promise<AppServers>
    troca(target: string): Promise<{ ok: boolean; erro?: string }>
  }
  computador?: {
    estado(): Promise<ComputerState>
    ouve(f: () => void): () => void
    pedePermissao(id: string): Promise<void>
    abreAjustesDoSistema(id: string): Promise<void>
    muda(a: AppSettings): Promise<void>
    alcance(a: AppScope): Promise<{ ok: boolean; erro?: string; endereco?: string }>
    copiaAgora(): Promise<{ ok: boolean; erro?: string }>
    restaura(path: string): Promise<{ ok: boolean; erro?: string }>
    escolheOutraPasta(): Promise<void>
    procuraAtualizacao(): Promise<{ versao: string | null; erro?: string }>
    atualizaAgora(): Promise<{ ok: boolean; erro?: string }>
    tentaAtualizacaoDeNovo?(version: string): Promise<{ ok: boolean; erro?: string }>
    reinicia(): Promise<void>
    ligaMaquina(m: {
      workspaceId: string
      workspaceNome: string
      maquinaId: string
      token?: string
      ligada: boolean
    }): Promise<{ ok: boolean; erro?: string }>
    esqueceMaquina(workspaceId: string): Promise<void>
    paraTodas(): Promise<void>
    trocaModo(): Promise<void>
    abre(path: string): Promise<void>
  }
}

export type NotchSize = 'menor' | 'padrao' | 'maior'
