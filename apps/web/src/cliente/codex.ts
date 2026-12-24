import type { AiAccount } from '@broto/tipos'
import type { ClaudeCodeVersion } from '@broto/tipos/versions'
import { type Provedores, pede } from './api'

export interface EntradaCodex {
  id: string
  url: string
  codigo: string
  estado: 'esperando' | 'pronta' | 'falhou' | 'expirou'
  erro?: string | null
}

export type ProvedoresComCodex = Provedores & { codex?: { instalado: boolean } }

export const codex = {
  entra: (ws: string, contaId?: string) =>
    pede<EntradaCodex>('POST', `/w/${ws}/ai-accounts/codex/sign-in`, contaId ? { contaId } : {}),
  entrada: (ws: string, id: string) => pede<EntradaCodex>('GET', `/w/${ws}/ai-accounts/codex/logins/${id}`),
  cancela: (ws: string, id: string) =>
    pede<{ ok: boolean }>('DELETE', `/w/${ws}/ai-accounts/codex/logins/${id}`),
  conclui: (ws: string, id: string, apelido?: string) =>
    pede<AiAccount>('POST', `/w/${ws}/ai-accounts/codex/logins/${id}/complete`, apelido ? { apelido } : {}),
  criaPorChave: (ws: string, apelido: string, credencial: string) =>
    pede<AiAccount>('POST', `/w/${ws}/ai-accounts`, { provedor: 'codex', apelido, credencial }),
  instala: (ws: string) =>
    pede<{ instalado: boolean; instalando: boolean; tamanhoMb: number }>('POST', `/w/${ws}/codex/install`),
  versao: (ws: string) => pede<ClaudeCodeVersion>('GET', `/w/${ws}/codex/version`),
  atualiza: (ws: string) => pede<ClaudeCodeVersion>('POST', `/w/${ws}/codex/update`),
}
