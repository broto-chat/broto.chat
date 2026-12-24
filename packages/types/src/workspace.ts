import { DEFAULT_WORKSPACE_POLICY, type WorkspacePolicy } from './autonomy'
import { type BrainRules, DEFAULT_BRAIN_RULES } from './brain'
import type { HousekeepingSettings } from './housekeeping'
import type { Id } from './id'
import type { Provider, WorkspacePrices } from './providers'
import { ALL_DEFAULT_PERMISSIONS, DEFAULT_LIMITS, type Permission, type PersonLimits } from './team'
import type { Scope } from './visibilidade'
import type { VoiceEngine } from './voice'

export interface Person {
  id: Id
  email: string
  nome: string
  foto?: string | null
  idioma?: WorkspaceLanguage
  doisFatores?: boolean
  criadoEm: number
}

export type WorkspaceLanguage = 'pt-BR' | 'en' | 'es'

export const LANGUAGES: Record<WorkspaceLanguage, string> = {
  'pt-BR': 'Português',
  en: 'English',
  es: 'Español',
}

export interface Invite {
  id: Id
  workspaceId: Id
  email: string
  cargo: Role
  token: string
  criadoPor: Id | null
  criadoEm: number
  aceitoEm: number | null
}

export interface Session {
  id: string
  tipo: 'browser' | 'token'
  nome: string
  criadoEm: number
  usadoEm: number | null
  expiraEm: number | null
  atual: boolean
}

export interface Preferences {
  notificacoes: {
    navegador: boolean
    email: boolean
    tipos: { aprovacoes: boolean; mencoes: boolean; falhas: boolean; entregas: boolean }
    silencio: { de: string; ate: string } | null
  }
  conversas: { fixadas: Id[]; silenciadas: Id[]; arquivadas: Id[] }
}

export const DEFAULT_PREFERENCES: Preferences = {
  notificacoes: {
    navegador: false,
    email: false,
    tipos: { aprovacoes: true, mencoes: true, falhas: true, entregas: false },
    silencio: null,
  },
  conversas: { fixadas: [], silenciadas: [], arquivadas: [] },
}

export type Role = 'owner' | 'admin' | 'member'

export interface Workspace {
  id: Id
  nome: string
  criadoEm: number
  ajustes: WorkspaceSettings
}

export interface WorkspaceSettings {
  autonomia: WorkspacePolicy
  linguagem: 'simples' | 'tecnica'
  comoFizAberto: boolean
  fuso: string
  principalId: Id | null
  zeladoria?: HousekeepingSettings
  maquinaPadraoId?: Id | null
  cerebroPadrao: { provedor: Provider; modelo: string } | null
  tetoMensal: number | null
  precos: WorkspacePrices
  permissoesTodos: Permission[]
  limites: PersonLimits
  cerebro: BrainRules
  visibilidade: Scope
  sso: SsoSettings
  cor?: string | null
  simbolo?: string | null
  logo?: string | null
  voz?: VoiceEngine | null
  networkExceptions?: string[]
}

export interface SsoSettings {
  ativo: boolean
  emissor: string
  clienteId: string
  dominios: string[]
  exigir: boolean
  provisionar: boolean
  cargoPadrao: 'admin' | 'member'
  grupos: { grupo: string; cargoTimeId: Id | null; setorId: Id | null }[]
  protocolo: 'oidc' | 'saml'
  saml: SamlSettings
  scim: boolean
}

export interface SamlSettings {
  entrada: string
  emissor: string
  certificado: string
}

export const DEFAULT_SSO: SsoSettings = {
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

export const DEFAULT_SETTINGS: WorkspaceSettings = {
  autonomia: DEFAULT_WORKSPACE_POLICY,
  visibilidade: 'tudo',
  sso: DEFAULT_SSO,
  linguagem: 'simples',
  comoFizAberto: false,
  fuso: 'America/Sao_Paulo',
  principalId: null,
  cerebroPadrao: null,
  tetoMensal: null,
  precos: {},
  permissoesTodos: ALL_DEFAULT_PERMISSIONS,
  limites: DEFAULT_LIMITS,
  cerebro: DEFAULT_BRAIN_RULES,
}
