import type { AiAccount } from '@broto/types'
import type { ClaudeCodeVersion } from '@broto/types/versions'
import { type Providers, pede } from './api'

export interface CodexLogin {
  id: string
  url: string
  codigo: string
  estado: 'esperando' | 'pronta' | 'falhou' | 'expirou'
  erro?: string | null
}

export type ProvidersWithCodex = Providers & { codex?: { instalado: boolean } }

export const codex = {
  entra: (ws: string, accountId?: string) =>
    pede<CodexLogin>('POST', `/w/${ws}/ai-accounts/codex/sign-in`, accountId ? { contaId: accountId } : {}),
  entrada: (ws: string, id: string) => pede<CodexLogin>('GET', `/w/${ws}/ai-accounts/codex/logins/${id}`),
  cancela: (ws: string, id: string) =>
    pede<{ ok: boolean }>('DELETE', `/w/${ws}/ai-accounts/codex/logins/${id}`),
  conclui: (ws: string, id: string, nickname?: string) =>
    pede<AiAccount>(
      'POST',
      `/w/${ws}/ai-accounts/codex/logins/${id}/complete`,
      nickname ? { apelido: nickname } : {},
    ),
  criaPorChave: (ws: string, nickname: string, credential: string) =>
    pede<AiAccount>('POST', `/w/${ws}/ai-accounts`, {
      provedor: 'codex',
      apelido: nickname,
      credencial: credential,
    }),
  instala: (ws: string) =>
    pede<{ instalado: boolean; instalando: boolean; tamanhoMb: number }>('POST', `/w/${ws}/codex/install`),
  versao: (ws: string) => pede<ClaudeCodeVersion>('GET', `/w/${ws}/codex/version`),
  atualiza: (ws: string) => pede<ClaudeCodeVersion>('POST', `/w/${ws}/codex/update`),
}
