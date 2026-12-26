import type { AccountWindow, Agent, Id } from '@broto/types'
import { AccountError, type AccountErrorCode } from './accountError'
import type { Provider, RequestRecord, ResponseRecord } from './history'
import { hideSecrets } from './tools/common'

export type AccountChoice =
  | {
      tipo: 'conta'
      id: Id
      apelido: string
      chave: string
      enderecoBase?: string | undefined
      pasta?: string | undefined
    }
  | { tipo: 'nenhuma' }
  | { tipo: 'esgotadas'; voltaEm?: number | undefined }
  | { tipo: 'fixa'; apelido: string; voltaEm?: number | undefined }

export interface AccountOptions {
  contaPara: (agent: Agent, skip: ReadonlySet<Id>) => AccountChoice
  marcaConta?:
    | ((accountId: Id, code: AccountErrorCode, rollbackIn?: number, error?: AccountError) => void)
    | undefined
  contaOk?: ((accountId: Id) => void) | undefined
  contaUso?: ((accountId: Id, windows: AccountWindow[]) => void) | undefined
}

const ACCOUNT_THAT_ERRORS_SWAP: ReadonlySet<AccountErrorCode> = new Set([
  'limite_esgotado',
  'credito_esgotado',
  'conta_desconectada',
  'login_expirado',
])

const NAME: Record<string, string> = {
  anthropic: 'Anthropic',
  openai: 'OpenAI',
  'claude-code': 'Claude',
  codex: 'Codex',
}

export function providerWithAccounts(
  agent: Agent,
  o: AccountOptions,
  factory: (account: {
    id: Id
    chave: string
    enderecoBase?: string | undefined
    pasta?: string | undefined
  }) => Provider,
  withoutAccount: () => Provider,
  onUse?: (accountId: Id, from?: string) => void,
): Provider {
  const name = NAME[agent.provedor] ?? agent.provedor
  return {
    async responde(p: RequestRecord): Promise<ResponseRecord> {
      const skip = new Set<Id>()
      let last: AccountError | null = null
      let from: string | undefined
      for (;;) {
        const e = o.contaPara(agent, skip)
        if (e.tipo === 'nenhuma') {
          if (last) throw last
          return withoutAccount().responde(p)
        }
        if (e.tipo === 'fixa')
          throw (
            last ??
            new AccountError(
              'limite_esgotado',
              `${name}, conta ${e.apelido}`,
              'pinned account unavailable',
              e.voltaEm,
            )
          )
        if (e.tipo === 'esgotadas')
          throw last ?? new AccountError('limite_esgotado', name, 'all accounts unavailable', e.voltaEm)
        try {
          const r = await factory(e).responde(p)
          o.contaOk?.(e.id)
          onUse?.(e.id, from)
          return r
        } catch (error) {
          if (!(error instanceof AccountError) || !ACCOUNT_THAT_ERRORS_SWAP.has(error.codigo)) throw error
          const safe = error.masked((t) => hideSecrets(agent.id, t))
          o.marcaConta?.(e.id, error.codigo, error.voltaEm, safe)
          skip.add(e.id)
          from = e.apelido
          last = error
        }
      }
    },
  }
}
