import { codexBin } from '@broto/config'
import { descobreRuntimes, testaCapacidade } from '@broto/engine'
import type { AiAccount, Id, MovedAgent } from '@broto/types'
import type { Context } from 'hono'
import { z } from 'zod'
import { aiAccountUsage } from '../aiAccountUsage'
import { connectFirstAccount, demoPending, leaveDemo, reconnectAccount } from '../firstAccount'
import type { RouteContext } from '../http/context'
import { tr } from '../http/language'
import { body, ofWs, RequestError, type Vars } from '../http/request'
import { listAcceptingOld } from '../http/schemas'
import {
  ACCOUNT_ADDRESS_REASON,
  isAddressReason,
  rejectCloudAddress,
  rejectLocalAddress,
} from '../localAddress'
import { accountFolder, type LoginAttempt } from '../loginClaude'
import { loginsCodexOf } from '../loginCodex'

export function aiAccountsRoutes({
  w,
  cfg,
  db,
  cifra,
  avisa,
  carregaChaves,
  relogios,
  loginsClaude,
  buscaLocal,
  doEscopo,
  exige,
}: RouteContext) {
  const ACCOUNT_PROVIDERS = ['anthropic', 'openai', 'ollama', 'claude-code', 'codex'] as const
  const loginsCodex = () => loginsCodexOf({ bin: codexBin(cfg), dataDir: cfg.DATA_DIR })
  const accountSecretName = (id: Id) => `conta-ia:${id}`
  const ACCOUNT_ROLLBACK_MS = 10 * 60_000
  const purgeAccounts = () => {
    for (const old of db.purgeRemovedAiAccounts(Date.now() - ACCOUNT_ROLLBACK_MS)) {
      db.deleteSecret(old.workspaceId, accountSecretName(old.id))
      if (old.provedor === 'claude-code') void loginsClaude.remove(accountFolder(cfg.DATA_DIR, old.id))
      if (old.provedor === 'codex') void loginsCodex().remove(accountFolder(cfg.DATA_DIR, old.id))
    }
  }
  const checkAiAccountAddresses = (ws: Id) => {
    for (const account of db.aiAccounts(ws)) {
      if (account.provedor !== 'openai' || !account.enderecoBase || account.estado === 'disabled') continue
      const reject = rejectCloudAddress(account.enderecoBase, { redePrivada: cfg.CONTAS_IA_REDE_PRIVADA })
      const nossa = account.estado === 'invalid' && isAddressReason(account.motivo)
      if (reject && account.estado !== 'invalid') {
        db.updateAiAccount(account.id, { estado: 'invalid', limiteAte: null, motivo: ACCOUNT_ADDRESS_REASON })
        db.register({
          workspaceId: ws,
          tipo: 'conta_ia.endereco_recusado',
          atorTipo: 'system',
          atorId: null,
          resumo: `The AI account ${account.apelido} stopped: its address is no longer accepted`,
          dados: { contaId: account.id },
        })
        avisa(ws, { tipo: 'contas_ia', workspaceId: ws })
      } else if (!reject && nossa) {
        db.updateAiAccount(account.id, { estado: 'active', motivo: null })
        avisa(ws, { tipo: 'contas_ia', workspaceId: ws })
      }
    }
  }
  const checkedAt = new Map<Id, number>()
  const checkLogins = (ws: Id) => {
    for (const account of db.aiAccounts(ws)) {
      const login = account.provedor === 'claude-code' || (account.provedor === 'codex' && !account.ultimos4)
      if (!login || account.estado === 'disabled') continue
      if (Date.now() - (checkedAt.get(account.id) ?? 0) < 10 * 60_000) continue
      checkedAt.set(account.id, Date.now())
      const folder = accountFolder(cfg.DATA_DIR, account.id)
      const check: Promise<{ logado: boolean; incerto?: boolean; motivo?: string }> =
        account.provedor === 'codex' ? loginsCodex().status(folder) : loginsClaude.status(folder)
      void check.then((st) => {
        if (st.incerto) return
        const current = db.aiAccount(account.id)
        if (!current || current.removidaEm) return
        if (!st.logado && current.estado !== 'invalid')
          db.updateAiAccount(account.id, { estado: 'invalid', limiteAte: null, motivo: st.motivo ?? null })
        else if (st.logado && current.estado === 'invalid')
          db.updateAiAccount(account.id, { estado: 'active' })
        else return
        avisa(ws, { tipo: 'contas_ia', workspaceId: ws })
      })
    }
  }
  relogios.aCada(purgeAccounts, 60_000)
  const demo = { db, notify: avisa, search: buscaLocal }
  const seen = (c: Context<{ Variables: Vars }>, moved: MovedAgent[]) => doEscopo(c, moved, (x) => x.id)

  const last4Of = (credential?: string) => (credential && credential.length >= 12 ? credential.slice(-4) : '')
  const requireAccountSlot = (workspaceId: Id) => {
    if (db.aiAccounts(workspaceId).length >= cfg.MAX_CONTAS_IA)
      throw new RequestError(
        409,
        'Each space can have up to {max} AI accounts. Remove one before adding another.',
        { max: cfg.MAX_CONTAS_IA },
      )
  }
  const accountEvent = (c: Context<{ Variables: Vars }>, type: string, summary: string, accountId: Id) =>
    db.register({
      workspaceId: c.get('workspace').id,
      tipo: type,
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: summary,
      dados: { contaId: accountId },
    })
  const accountSchema = z.object({
    provedor: z.enum(ACCOUNT_PROVIDERS),
    apelido: z.string().trim().min(1).max(80),
    email: z.string().trim().max(200).default(''),
    plano: z.string().trim().max(80).default(''),
    credencial: z.string().trim().min(1).max(20_000).optional(),
    runtime: z.enum(['ollama', 'lmstudio', 'outro']).optional(),
    enderecoBase: z.string().trim().max(500).optional(),
    modelo: z.string().trim().max(120).optional(),
  })
  const rejectAddress = (v: string) => rejectLocalAddress(v, { redePrivada: cfg.CONTAS_IA_REDE_PRIVADA })

  w.get('/ai-accounts', (c) => {
    exige(c, 'chaves.ia')
    purgeAccounts()
    checkLogins(c.get('workspace').id)
    checkAiAccountAddresses(c.get('workspace').id)
    return c.json(db.aiAccounts(c.get('workspace').id))
  })

  w.get('/ai-accounts/usage', (c) => {
    exige(c, 'custos.ver')
    return c.json(aiAccountUsage(db, c.get('workspace').id))
  })

  w.post('/ai-accounts/claude/sign-in', async (c) => {
    exige(c, 'chaves.ia')
    const ws = c.get('workspace')
    const b = await body(c, z.object({ contaId: z.string().max(80).optional() }))
    if (b.contaId) {
      const account = ofWs(db.aiAccount(b.contaId), ws)
      if (account.removidaEm || account.provedor !== 'claude-code') throw new RequestError(404, 'Not found.')
    } else requireAccountSlot(ws.id)
    try {
      const e = await loginsClaude.start(ws.id, c.get('pessoa').id, b.contaId ?? null)
      return c.json({ id: e.id, url: e.url, estado: e.estado }, 201)
    } catch (error) {
      throw RequestError.from(409, error)
    }
  })

  const inputOf = (c: Context<{ Variables: Vars }>) => {
    const e = loginsClaude.input(c.req.param('entrada') ?? '')
    if (!e || e.workspaceId !== c.get('workspace').id || e.pessoaId !== c.get('pessoa').id)
      throw new RequestError(404, 'That sign-in no longer exists. Start again.')
    return e
  }

  w.get('/ai-accounts/claude/logins/:entrada', (c) => {
    exige(c, 'chaves.ia')
    const e = inputOf(c)
    return c.json({ id: e.id, url: e.url, estado: e.estado, erro: e.erro ? tr(c, e.erro) : null })
  })

  w.delete('/ai-accounts/claude/logins/:entrada', (c) => {
    exige(c, 'chaves.ia')
    loginsClaude.cancel(inputOf(c).id)
    return c.json({ ok: true })
  })

  w.post('/ai-accounts/claude/logins/:entrada/code', async (c) => {
    exige(c, 'chaves.ia')
    const ws = c.get('workspace')
    const e = inputOf(c)
    const b = await body(
      c,
      z.object({ codigo: z.string().min(1).max(2000), apelido: z.string().trim().min(1).max(80).optional() }),
    )
    let done: LoginAttempt
    try {
      done = await loginsClaude.code(e.id, b.codigo)
    } catch (error) {
      throw RequestError.from(400, error)
    }
    if (done.estado !== 'pronta' || !done.status)
      throw new RequestError(400, done.erro ?? 'The sign-in failed.')
    const email = done.status.email ?? ''
    const repetida = email
      ? db
          .aiAccounts(ws.id)
          .find(
            (x) =>
              x.provedor === 'claude-code' &&
              x.id !== done.contaId &&
              x.email.toLowerCase() === email.toLowerCase(),
          )
      : undefined
    if (repetida) {
      if (!done.contaId) await loginsClaude.remove(done.pasta)
      loginsClaude.close(e.id)
      throw new RequestError(409, 'That Claude account is already connected as {name}.', {
        name: repetida.apelido,
      })
    }
    let account: AiAccount
    if (done.contaId) {
      account = db.updateAiAccount(done.contaId, {
        estado: 'active',
        limiteAte: null,
        ...(email ? { email } : {}),
        ...(done.status.plano ? { plano: done.status.plano } : {}),
      }) as AiAccount
      accountEvent(
        c,
        'conta_ia.entrou',
        `Signed in again to the Claude account ${account.apelido}`,
        account.id,
      )
    } else {
      const base = b.apelido || 'Claude'
      let nickname = base
      for (
        let i = 2;
        db.aiAccounts(ws.id).some((x) => x.apelido.toLowerCase() === nickname.toLowerCase());
        i++
      )
        nickname = `${base} ${i}`
      account = db.createAiAccount({
        ...(done.reservada ? { id: done.reservada } : {}),
        workspaceId: ws.id,
        provedor: 'claude-code',
        apelido: nickname,
        email,
        plano: done.status.plano ?? '',
        ultimos4: '',
        criadoPor: c.get('pessoa').id,
      })
      loginsClaude.pinFolder(e.id, account.id)
      accountEvent(c, 'conta_ia.criada', `Connected the Claude account ${account.apelido}`, account.id)
    }
    loginsClaude.close(e.id)
    checkedAt.set(account.id, Date.now())
    const connect = done.contaId ? reconnectAccount : connectFirstAccount
    const agentesMovidos = await connect(demo, account, c.get('pessoa').id)
    avisa(ws.id, { tipo: 'contas_ia', workspaceId: ws.id })
    return c.json({ ...account, agentesMovidos: seen(c, agentesMovidos) }, done.contaId ? 200 : 201)
  })

  w.get('/ai-accounts/local', async (c) => {
    exige(c, 'chaves.ia')
    const runtimes = await descobreRuntimes(buscaLocal ? { busca: buscaLocal } : {})
    return c.json({ runtimes })
  })

  const localTestSchema = z.object({
    base: z.string().trim().max(500),
    modelo: z.string().trim().min(1).max(120),
  })
  w.post('/ai-accounts/local/test', async (c) => {
    exige(c, 'chaves.ia')
    const b = await body(c, localTestSchema)
    if (rejectLocalAddress(b.base, { redePrivada: false }))
      throw new RequestError(400, 'The test only works for a model on this machine (127.0.0.1).')
    const capacity = await testaCapacidade(b.base, b.modelo, buscaLocal ? { busca: buscaLocal } : {})
    return c.json({ capacidade: capacity })
  })

  w.post('/ai-accounts', async (c) => {
    exige(c, 'chaves.ia')
    const ws = c.get('workspace')
    const b = await body(c, accountSchema)
    if (b.provedor === 'claude-code')
      throw new RequestError(
        400,
        'A Claude account signs in through Anthropic login: use Add account › Claude account.',
      )
    if ((b.provedor === 'anthropic' || b.provedor === 'openai' || b.provedor === 'codex') && !b.credencial)
      throw new RequestError(400, 'The account key is missing.')
    if (b.provedor === 'ollama') {
      if (!b.enderecoBase) throw new RequestError(400, 'The local model address is missing.')
      const reject = rejectAddress(b.enderecoBase)
      if (reject) throw new RequestError(400, reject)
    } else if (b.provedor === 'openai' && b.enderecoBase) {
      const reject = rejectCloudAddress(b.enderecoBase, { redePrivada: cfg.CONTAS_IA_REDE_PRIVADA })
      if (reject) throw new RequestError(400, reject)
      if (b.runtime || b.modelo)
        throw new RequestError(400, 'Runtime and model only apply to a local account.')
    } else if (b.enderecoBase || b.runtime || b.modelo)
      throw new RequestError(400, 'Address, runtime and model only apply to a local account.')
    if (db.aiAccounts(ws.id).some((x) => x.apelido.toLowerCase() === b.apelido.toLowerCase()))
      throw new RequestError(409, 'An account named {name} already exists.', { name: b.apelido })
    requireAccountSlot(ws.id)
    const { credencial, enderecoBase, ...resto } = b
    const account = db.createAiAccount({
      workspaceId: ws.id,
      ...resto,
      ...(enderecoBase ? { enderecoBase: enderecoBase.replace(/\/+$/, '') } : {}),
      ultimos4: last4Of(credencial),
      criadoPor: c.get('pessoa').id,
    })
    if (credencial) db.saveSecret(ws.id, accountSecretName(account.id), await cifra.cifra(credencial))
    await carregaChaves(ws.id)
    accountEvent(c, 'conta_ia.criada', `Added the AI account ${account.apelido}`, account.id)
    const agentesMovidos = await connectFirstAccount(demo, account, c.get('pessoa').id)
    avisa(ws.id, { tipo: 'contas_ia', workspaceId: ws.id })
    return c.json({ ...account, agentesMovidos: seen(c, agentesMovidos) }, 201)
  })

  w.get('/ai-accounts/demo', async (c) => {
    exige(c, 'chaves.ia')
    return c.json({ pending: await demoPending(demo, c.get('workspace').id) })
  })

  w.post('/ai-accounts/:id/use', async (c) => {
    exige(c, 'chaves.ia')
    const ws = c.get('workspace')
    const account = ofWs(db.aiAccount(c.req.param('id')), ws)
    if (account.removidaEm) throw new RequestError(404, 'Not found.')
    const b = await body(c, z.object({ modelo: accountSchema.shape.modelo }))
    const result = await leaveDemo(demo, account, c.get('pessoa').id, b.modelo)
    avisa(ws.id, { tipo: 'contas_ia', workspaceId: ws.id })
    return c.json({ ...result, moved: seen(c, result.moved) })
  })

  w.patch('/ai-accounts/reorder', async (c) => {
    exige(c, 'chaves.ia')
    const ws = c.get('workspace')
    const b = await body(c, z.object({ ids: z.array(z.string()).max(200) }))
    if (!db.reorderAiAccounts(ws.id, b.ids))
      throw new RequestError(400, 'The new order must include every account, once each.')
    db.register({
      workspaceId: ws.id,
      tipo: 'conta_ia.reordenada',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: 'Changed the order in which AI accounts are used',
      dados: { ids: b.ids },
    })
    avisa(ws.id, { tipo: 'contas_ia', workspaceId: ws.id })
    return c.json(db.aiAccounts(ws.id))
  })

  w.patch('/ai-accounts/:id', async (c) => {
    exige(c, 'chaves.ia')
    const ws = c.get('workspace')
    const account = ofWs(db.aiAccount(c.req.param('id')), ws)
    if (account.removidaEm) throw new RequestError(404, 'Not found.')
    const b = await body(
      c,
      z.object({
        apelido: accountSchema.shape.apelido.optional(),
        email: accountSchema.shape.email.optional(),
        plano: accountSchema.shape.plano.optional(),
        estado: listAcceptingOld('ai_accounts.state', ['active', 'disabled']).optional(),
      }),
    )
    if (
      b.apelido &&
      db
        .aiAccounts(ws.id)
        .some((x) => x.id !== account.id && x.apelido.toLowerCase() === b.apelido?.toLowerCase())
    )
      throw new RequestError(409, 'An account named {name} already exists.', { name: b.apelido })
    if (b.estado === 'active' && account.estado === 'invalid' && isAddressReason(account.motivo))
      throw new RequestError(409, ACCOUNT_ADDRESS_REASON)
    if (b.estado === 'active' && account.estado === 'invalid')
      throw new RequestError(
        409,
        "This account's credential is no longer valid. Replace the credential to reactivate it.",
      )
    const fresh = db.updateAiAccount(account.id, b)
    accountEvent(c, 'conta_ia.alterada', `Changed the AI account ${account.apelido}`, account.id)
    avisa(ws.id, { tipo: 'contas_ia', workspaceId: ws.id })
    return c.json(fresh)
  })

  w.put('/ai-accounts/:id/credential', async (c) => {
    exige(c, 'chaves.ia')
    const ws = c.get('workspace')
    const account = ofWs(db.aiAccount(c.req.param('id')), ws)
    if (account.removidaEm) throw new RequestError(404, 'Not found.')
    if (account.provedor === 'claude-code' || (account.provedor === 'ollama' && !account.enderecoBase))
      throw new RequestError(400, 'This account does not use a key.')
    const b = await body(c, z.object({ credencial: accountSchema.shape.credencial.unwrap() }))
    db.saveSecret(ws.id, accountSecretName(account.id), await cifra.cifra(b.credencial))
    const fresh = db.swapAiAccountCredential(account.id, last4Of(b.credencial))
    await carregaChaves(ws.id)
    accountEvent(
      c,
      'conta_ia.credencial_trocada',
      `Replaced the credential of the AI account ${account.apelido}`,
      account.id,
    )
    avisa(ws.id, { tipo: 'contas_ia', workspaceId: ws.id })
    return c.json(fresh)
  })

  w.delete('/ai-accounts/:id', (c) => {
    exige(c, 'chaves.ia')
    const ws = c.get('workspace')
    const account = ofWs(db.aiAccount(c.req.param('id')), ws)
    if (account.removidaEm) throw new RequestError(404, 'Not found.')
    db.removeAiAccount(account.id)
    accountEvent(c, 'conta_ia.removida', `Removed the AI account ${account.apelido}`, account.id)
    avisa(ws.id, { tipo: 'contas_ia', workspaceId: ws.id })
    return c.json({ ok: true, voltaAte: Date.now() + ACCOUNT_ROLLBACK_MS })
  })

  w.post('/ai-accounts/:id/restore', (c) => {
    exige(c, 'chaves.ia')
    const ws = c.get('workspace')
    const account = ofWs(db.aiAccount(c.req.param('id')), ws)
    if (!account.removidaEm || account.removidaEm < Date.now() - ACCOUNT_ROLLBACK_MS)
      throw new RequestError(404, 'Not found.')
    requireAccountSlot(ws.id)
    const rollback = db.restoreAiAccount(account.id)
    accountEvent(c, 'conta_ia.restaurada', `Brought back the AI account ${account.apelido}`, account.id)
    avisa(ws.id, { tipo: 'contas_ia', workspaceId: ws.id })
    return c.json(rollback)
  })

  return { confereEnderecosContasIa: checkAiAccountAddresses }
}
