import type { Config } from '@broto/config'
import type { Db } from '@broto/db'
import type { CodigoErroConta, ErroDeConta, EscolhaDeConta } from '@broto/engine'
import type { AccountWindow, Agent, AiAccount, Id, Notice } from '@broto/types'
import type { Cipher } from '../cipher'
import { SECRETS } from '../keys'
import { rejectLocalAddress } from '../localAddress'
import { accountFolder, type LoginsClaude } from '../loginClaude'
import type { Log } from '../observability'
import { sameAddress } from '../voice'

export function createKeys(db: Db, cipher: Cipher) {
  const keys = new Map<string, string>()
  const loadKeys = async (ws: Id) => {
    for (const n of SECRETS) {
      const v = db.secret(ws, n)
      if (v) keys.set(`${ws}:${n}`, await cipher.decifra(v).catch(() => ''))
      else keys.delete(`${ws}:${n}`)
    }
    for (const k of [...keys.keys()]) if (k.startsWith(`${ws}:conta-ia:`)) keys.delete(k)
    for (const account of db.aiAccounts(ws)) {
      const v = db.secret(ws, `conta-ia:${account.id}`)
      if (v) keys.set(`${ws}:conta-ia:${account.id}`, await cipher.decifra(v).catch(() => ''))
    }
  }
  void (async () => {
    for (const w of db.allWorkspaces()) {
      await loadKeys(w.id).catch(() => {})
      keys.set(`${w.id}:carregado`, '1')
    }
  })()
  return { chaves: keys, carregaChaves: loadKeys }
}

export const environmentOf = (cfg: Config): Record<string, string | undefined> => ({
  ANTHROPIC_API_KEY: cfg.ANTHROPIC_API_KEY,
  OPENAI_API_KEY: cfg.OPENAI_API_KEY,
  OPENAI_BASE_URL: cfg.OPENAI_BASE_URL,
  VOZ_URL: cfg.VOZ_URL,
  VOZ_API_KEY: cfg.VOZ_API_KEY,
  VOZ_MODELO: cfg.VOZ_MODELO,
})

function forTeamAddresses(
  environment: Record<string, string | undefined>,
  chaves: ReadonlyMap<string, string>,
  ws: Id,
  voiceAddress: string | undefined,
) {
  const moved = (name: string, chosen = chaves.get(`${ws}:${name}`)) =>
    Boolean(chosen) && !sameAddress(chosen, environment[name])
  const allowed = { ...environment }
  if (moved('OPENAI_BASE_URL')) delete allowed.OPENAI_API_KEY
  if (moved('VOZ_URL') || moved('VOZ_URL', voiceAddress)) delete allowed.VOZ_API_KEY
  return allowed
}

export function environmentFor(
  db: Db,
  environment: Record<string, string | undefined>,
  chaves: ReadonlyMap<string, string>,
  ws: Id,
  voiceAddress?: string,
) {
  if (db.hasServerOwner(ws)) return forTeamAddresses(environment, chaves, ws, voiceAddress)
  const own = { ...environment }
  if (own.ANTHROPIC_API_KEY) delete own.ANTHROPIC_API_KEY
  if (own.OPENAI_API_KEY) {
    delete own.OPENAI_API_KEY
    delete own.OPENAI_BASE_URL
  }
  if (own.VOZ_API_KEY) {
    delete own.VOZ_API_KEY
    delete own.VOZ_URL
    delete own.VOZ_MODELO
  }
  return own
}

export interface DepsAiAccounts {
  db: Db
  cfg: Config
  chaves: Map<string, string>
  loginsClaude: LoginsClaude
  log: Log
  avisa: (ws: Id, a: Notice) => void
}

export function createAiAccounts({ db, cfg, chaves, loginsClaude, log, avisa }: DepsAiAccounts) {
  const accountFor = (agent: Agent, skip: ReadonlySet<Id>): EscolhaDeConta => {
    const ws = agent.workspaceId
    if (!['anthropic', 'openai', 'claude-code', 'codex'].includes(agent.provedor)) return { tipo: 'nenhuma' }
    const now = Date.now()
    const accounts = db
      .aiAccounts(ws)
      .filter((x) => x.provedor === agent.provedor && !x.removidaEm && x.estado !== 'disabled')
    if (!accounts.length) return { tipo: 'nenhuma' }
    const keyOf = (id: Id) => chaves.get(`${ws}:conta-ia:${id}`) || ''
    const login = (x: AiAccount) => x.provedor === 'claude-code' || (x.provedor === 'codex' && !keyOf(x.id))
    const free = (x: AiAccount) =>
      !skip.has(x.id) &&
      (login(x) || !!keyOf(x.id)) &&
      (x.estado === 'active' || (x.estado === 'limit' && (x.limiteAte ?? 0) <= now))
    const choose = (x: AiAccount): EscolhaDeConta => ({
      tipo: 'conta',
      id: x.id,
      apelido: x.apelido,
      chave: login(x) ? '' : keyOf(x.id),
      ...(x.enderecoBase ? { enderecoBase: x.enderecoBase } : {}),
      ...(login(x) ? { pasta: accountFolder(cfg.DATA_DIR, x.id) } : {}),
    })
    const pin = agent.contaIaId ? accounts.find((x) => x.id === agent.contaIaId) : undefined
    if (pin)
      return free(pin)
        ? choose(pin)
        : { tipo: 'fixa', apelido: pin.apelido, voltaEm: pin.limiteAte ?? undefined }
    const account = accounts.find(free)
    if (account) return choose(account)
    const rollback = accounts
      .map((x) => x.limiteAte ?? 0)
      .filter((t) => t > now)
      .sort((a, b) => a - b)[0]
    return { tipo: 'esgotadas', voltaEm: rollback }
  }

  const accountMark = (accountId: Id, code: CodigoErroConta, rollbackIn?: number, error?: ErroDeConta) => {
    const account = db.aiAccount(accountId)
    if (!account) return
    if (error)
      log.warn('AI account stopped', { contaId: accountId, codigo: code, bruto: error.bruto.slice(0, 600) })
    const limit = code === 'limite_esgotado' || code === 'credito_esgotado'
    if (!limit && account.provedor === 'claude-code') {
      void loginsClaude.status(accountFolder(cfg.DATA_DIR, account.id)).then((st) => {
        if (st.logado) {
          log.warn('Claude account failed but is still signed in; not marked as refused', {
            contaId: accountId,
            codigo: code,
          })
          return
        }
        applyMark(account, code, rollbackIn, st.motivo ?? error?.message)
      })
      return
    }
    applyMark(account, code, rollbackIn, error?.message)
  }
  const applyMark = (account: AiAccount, code: CodigoErroConta, rollbackIn?: number, reason?: string) => {
    const accountId = account.id
    const fresh =
      code === 'limite_esgotado' || code === 'credito_esgotado'
        ? db.updateAiAccount(accountId, {
            estado: 'limit',
            limiteAte: rollbackIn ?? Date.now() + (code === 'credito_esgotado' ? 6 : 1) * 3600_000,
            motivo: reason ?? null,
          })
        : db.updateAiAccount(accountId, { estado: 'invalid', limiteAte: null, motivo: reason ?? null })
    db.register({
      workspaceId: account.workspaceId,
      tipo: 'conta_ia.indisponivel',
      atorTipo: 'system',
      atorId: null,
      resumo: `The AI account ${account.apelido} became ${fresh?.estado === 'invalid' ? 'without access' : 'at the limit'}`,
      dados: { contaId: accountId, codigo: code },
    })
    avisa(account.workspaceId, { tipo: 'contas_ia', workspaceId: account.workspaceId })
  }
  const accountUsage = (accountId: Id, windows: AccountWindow[]) => {
    if (db.aiAccount(accountId)) db.saveAiAccountWindows(accountId, windows)
  }
  const accountOk = (accountId: Id) => {
    const account = db.aiAccount(accountId)
    if (account?.estado !== 'limit') return
    db.updateAiAccount(accountId, { estado: 'active', limiteAte: null })
    avisa(account.workspaceId, { tipo: 'contas_ia', workspaceId: account.workspaceId })
  }
  const accountLocalAddress = (ws: Id) => {
    const account = db
      .aiAccounts(ws)
      .find(
        (x) =>
          x.provedor === 'ollama' &&
          x.estado === 'active' &&
          x.enderecoBase &&
          !rejectLocalAddress(x.enderecoBase, { redePrivada: cfg.CONTAS_IA_REDE_PRIVADA }),
      )
    return account?.enderecoBase?.replace(/\/v1\/?$/, '')
  }
  return {
    contaPara: accountFor,
    marcaConta: accountMark,
    contaOk: accountOk,
    contaUso: accountUsage,
    enderecoLocalDaConta: accountLocalAddress,
  }
}
