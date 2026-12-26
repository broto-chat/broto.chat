import type { Db } from '@broto/db'
import {
  type AiAccount,
  type Brain,
  brainOfAccount,
  type DemoMissing,
  type DemoPending,
  type Id,
  type LeaveDemoResult,
  type MovedAgent,
  type Notice,
} from '@broto/types'

const LOCAL_WAIT_MS = 800

export interface LeaveDemoDeps {
  db: Db
  notify: (ws: Id, notice: Notice) => void
  search?: typeof fetch | undefined
}

async function localModels(address: string, search: typeof fetch): Promise<string[] | null> {
  try {
    const r = await search(`${address}/models`, {
      redirect: 'error',
      signal: AbortSignal.timeout(LOCAL_WAIT_MS),
    })
    if (!r.ok) return null
    const listed = (await r.json()) as { data?: { id?: unknown }[] }
    return (listed.data ?? [])
      .map((x) => x.id)
      .filter((id): id is string => typeof id === 'string' && id.length > 0)
  } catch {
    return null
  }
}

const demoAgents = (db: Db, account: AiAccount) =>
  db
    .agents(account.workspaceId)
    .filter((a) => a.provedor === 'demo' && (!a.somenteLocal || account.provedor === 'ollama'))

function mustPin(db: Db, account: AiAccount): boolean {
  if (account.provedor === 'ollama' || account.enderecoBase) return true
  const same = db.aiAccounts(account.workspaceId).filter((x) => x.provedor === account.provedor)
  return same[0]?.id !== account.id
}

type Plan = { brain: Brain; models: string[] } | { missing: DemoMissing; models: string[] }

const signsInByLogin = (a: AiAccount) =>
  a.provedor === 'claude-code' || (a.provedor === 'codex' && !a.ultimos4)

function broken(account: AiAccount): DemoMissing | null {
  if (account.estado === 'invalid') return signsInByLogin(account) ? 'signedOut' : 'refused'
  if (account.estado === 'disabled') return 'refused'
  if (account.estado === 'limit' && (!account.limiteAte || account.limiteAte > Date.now())) return 'limit'
  return null
}

async function plan(account: AiAccount, search: typeof fetch, chosen?: string): Promise<Plan> {
  const stopped = broken(account)
  if (stopped) return { missing: stopped, models: [] }
  let model = chosen
  let models: string[] = []
  if (account.provedor === 'ollama' && account.enderecoBase) {
    const listed = await localModels(account.enderecoBase, search)
    if (!listed?.length) return { missing: 'noModels', models }
    models = listed
    const wanted = chosen || account.modelo
    if (wanted && !listed.includes(wanted) && !listed.includes(`${wanted}:latest`))
      return { missing: 'model', models }
    model = wanted || (listed.length === 1 ? listed[0] : undefined)
    if (!model) return { missing: 'model', models }
  }
  const brain = brainOfAccount(account, model)
  return brain ? { brain, models } : { missing: 'model', models }
}

const pendingOf = (account: AiAccount, missing: DemoMissing, models: string[]) => ({
  missing,
  accountId: account.id,
  apelido: account.apelido,
  models,
  until: missing === 'limit' ? account.limiteAte : null,
})

const movedBefore = (db: Db, ws: Id) => db.events(ws, 1, { tipo: 'conta_ia.agentes_ligados' }).length > 0

export async function demoPending(
  { db, search = fetch }: LeaveDemoDeps,
  ws: Id,
): Promise<DemoPending | null> {
  const accounts = db.aiAccounts(ws).filter((a) => a.estado !== 'disabled' && demoAgents(db, a).length)
  if (!accounts.length || movedBefore(db, ws)) return null
  const plans = await Promise.all(accounts.map(async (a) => ({ a, found: await plan(a, search) })))
  if (plans.some(({ found }) => !('missing' in found) && !found.models.length)) return null
  const last = plans.at(-1) as (typeof plans)[number]
  const missing = 'missing' in last.found ? last.found.missing : 'model'
  return pendingOf(last.a, missing, last.found.models)
}

export async function leaveDemo(
  { db, notify, search = fetch }: LeaveDemoDeps,
  account: AiAccount,
  personId: Id,
  chosen?: string,
): Promise<LeaveDemoResult> {
  if (!demoAgents(db, account).length) return { moved: [], pending: null }
  const found = await plan(account, search, chosen)
  if ('missing' in found) return { moved: [], pending: pendingOf(account, found.missing, found.models) }
  const { brain } = found

  const ws = account.workspaceId
  const contaIaId = mustPin(db, account) ? account.id : null
  const moved: MovedAgent[] = []
  for (const agent of demoAgents(db, account)) {
    const fresh = db.updateAgent(agent.id, { ...brain, contaIaId })
    if (!fresh) continue
    moved.push({ id: fresh.id, nome: fresh.nome })
    notify(ws, { tipo: 'agente', agente: fresh })
  }
  if (moved.length)
    db.register({
      workspaceId: ws,
      tipo: 'conta_ia.agentes_ligados',
      atorTipo: 'person',
      atorId: personId,
      resumo: `Moved ${moved.map((a) => a.nome).join(', ')} from demo mode to the AI account ${account.apelido}`,
      dados: { contaId: account.id, agentes: moved.map((a) => a.id) },
    })
  return { moved, pending: null }
}

async function works(account: AiAccount, search: typeof fetch): Promise<boolean> {
  return account.estado !== 'disabled' && !('missing' in (await plan(account, search)))
}

export async function connectFirstAccount(
  deps: LeaveDemoDeps,
  account: AiAccount,
  personId: Id,
): Promise<MovedAgent[]> {
  const others = deps.db.aiAccounts(account.workspaceId).filter((x) => x.id !== account.id)
  for (const other of others) if (await works(other, deps.search ?? fetch)) return []
  return (await leaveDemo(deps, account, personId)).moved
}

export async function reconnectAccount(
  deps: LeaveDemoDeps,
  account: AiAccount,
  personId: Id,
): Promise<MovedAgent[]> {
  if (movedBefore(deps.db, account.workspaceId)) return []
  return connectFirstAccount(deps, account, personId)
}
