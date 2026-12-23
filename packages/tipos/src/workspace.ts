import { POLITICA_WORKSPACE_PADRAO, type PoliticaWorkspace } from './autonomia'
import { REGRAS_CEREBRO_PADRAO, type RegrasCerebro } from './cerebro'
import { LIMITES_PADRAO, type LimitesPessoa, PERMISSOES_TODOS_PADRAO, type Permissao } from './equipe'
import type { Id } from './id'
import type { PrecosDoWorkspace, Provedor } from './provedores'
import type { Escopo } from './visibilidade'
import type { MotorVoz } from './voz'
import type { AjustesZeladoria } from './zeladoria'

export interface Pessoa {
  id: Id
  email: string
  nome: string
  foto?: string | null
  idioma?: Idioma
  doisFatores?: boolean
  criadoEm: number
}

export type Idioma = 'pt-BR' | 'en' | 'es'

export const IDIOMAS: Record<Idioma, string> = { 'pt-BR': 'Português', en: 'English', es: 'Español' }

export interface Convite {
  id: Id
  workspaceId: Id
  email: string
  cargo: Cargo
  token: string
  criadoPor: Id | null
  criadoEm: number
  aceitoEm: number | null
}

export interface Sessao {
  id: string
  tipo: 'browser' | 'token'
  nome: string
  criadoEm: number
  usadoEm: number | null
  expiraEm: number | null
  atual: boolean
}

export interface Preferencias {
  notificacoes: {
    navegador: boolean
    email: boolean
    tipos: { aprovacoes: boolean; mencoes: boolean; falhas: boolean; entregas: boolean }
    silencio: { de: string; ate: string } | null
  }
  conversas: { fixadas: Id[]; silenciadas: Id[]; arquivadas: Id[] }
}

export const PREFERENCIAS_PADRAO: Preferencias = {
  notificacoes: {
    navegador: false,
    email: false,
    tipos: { aprovacoes: true, mencoes: true, falhas: true, entregas: false },
    silencio: null,
  },
  conversas: { fixadas: [], silenciadas: [], arquivadas: [] },
}

export type Cargo = 'owner' | 'admin' | 'member'

export interface Workspace {
  id: Id
  nome: string
  criadoEm: number
  ajustes: AjustesWorkspace
}

export interface AjustesWorkspace {
  autonomia: PoliticaWorkspace
  linguagem: 'simples' | 'tecnica'
  comoFizAberto: boolean
  fuso: string
  principalId: Id | null
  zeladoria?: AjustesZeladoria
  maquinaPadraoId?: Id | null
  cerebroPadrao: { provedor: Provedor; modelo: string } | null
  tetoMensal: number | null
  precos: PrecosDoWorkspace
  permissoesTodos: Permissao[]
  limites: LimitesPessoa
  cerebro: RegrasCerebro
  visibilidade: Escopo
  sso: AjustesSso
  cor?: string | null
  simbolo?: string | null
  logo?: string | null
  voz?: MotorVoz | null
}

export interface AjustesSso {
  ativo: boolean
  emissor: string
  clienteId: string
  dominios: string[]
  exigir: boolean
  provisionar: boolean
  cargoPadrao: 'admin' | 'member'
  grupos: { grupo: string; cargoTimeId: Id | null; setorId: Id | null }[]
  protocolo: 'oidc' | 'saml'
  saml: AjustesSaml
  scim: boolean
}

export interface AjustesSaml {
  entrada: string
  emissor: string
  certificado: string
}

export const SSO_PADRAO: AjustesSso = {
  ativo: false,
  emissor: '',
  clienteId: '',
  dominios: [],
  exigir: false,
  provisionar: true,
  cargoPadrao: 'member',
  grupos: [],
  protocolo: 'oidc',
  saml: { entrada: '', emissor: '', certificado: '' },
  scim: false,
}

export const AJUSTES_PADRAO: AjustesWorkspace = {
  autonomia: POLITICA_WORKSPACE_PADRAO,
  visibilidade: 'tudo',
  sso: SSO_PADRAO,
  linguagem: 'simples',
  comoFizAberto: false,
  fuso: 'America/Sao_Paulo',
  principalId: null,
  cerebroPadrao: null,
  tetoMensal: null,
  precos: {},
  permissoesTodos: PERMISSOES_TODOS_PADRAO,
  limites: LIMITES_PADRAO,
  cerebro: REGRAS_CEREBRO_PADRAO,
}
