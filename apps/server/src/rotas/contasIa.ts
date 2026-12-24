import { codexBin } from '@broto/config'
import { descobreRuntimes, testaCapacidade } from '@broto/engine'
import type { AiAccount, Id } from '@broto/types'
import type { Context } from 'hono'
import { z } from 'zod'
import {
  ehMotivoDoEndereco,
  MOTIVO_ENDERECO_CONTA,
  recusaEnderecoLocal,
  recusaEnderecoNuvem,
} from '../enderecoLocal'
import type { RouteContext } from '../http/context'
import { tr } from '../http/language'
import { body, ofWs, RequestError, type Vars } from '../http/request'
import { listAcceptingOld } from '../http/schemas'
import { type Entrada, pastaDaConta } from '../loginClaude'
import { loginsCodexDe } from '../loginCodex'

export function rotas({
  w,
  cfg,
  db,
  cifra,
  avisa,
  carregaChaves,
  relogios,
  loginsClaude,
  buscaLocal,
  exige,
}: RouteContext) {
  const PROVEDORES_CONTA = ['anthropic', 'openai', 'ollama', 'claude-code', 'codex'] as const
  const loginsCodex = () => loginsCodexDe({ bin: codexBin(cfg), dataDir: cfg.DATA_DIR })
  const nomeSegredoConta = (id: Id) => `conta-ia:${id}`
  const VOLTA_CONTA_MS = 10 * 60_000
  const purgaContas = () => {
    for (const velha of db.purgeRemovedAiAccounts(Date.now() - VOLTA_CONTA_MS)) {
      db.deleteSecret(velha.workspaceId, nomeSegredoConta(velha.id))
      if (velha.provedor === 'claude-code') void loginsClaude.remove(pastaDaConta(cfg.DATA_DIR, velha.id))
      if (velha.provedor === 'codex') void loginsCodex().remove(pastaDaConta(cfg.DATA_DIR, velha.id))
    }
  }
  const confereEnderecosContasIa = (ws: Id) => {
    for (const conta of db.aiAccounts(ws)) {
      if (conta.provedor !== 'openai' || !conta.enderecoBase || conta.estado === 'disabled') continue
      const recusa = recusaEnderecoNuvem(conta.enderecoBase, { redePrivada: cfg.CONTAS_IA_REDE_PRIVADA })
      const nossa = conta.estado === 'invalid' && ehMotivoDoEndereco(conta.motivo)
      if (recusa && conta.estado !== 'invalid') {
        db.updateAiAccount(conta.id, { estado: 'invalid', limiteAte: null, motivo: MOTIVO_ENDERECO_CONTA })
        db.register({
          workspaceId: ws,
          tipo: 'conta_ia.endereco_recusado',
          atorTipo: 'system',
          atorId: null,
          resumo: `The AI account ${conta.apelido} stopped: its address is no longer accepted`,
          dados: { contaId: conta.id },
        })
        avisa(ws, { tipo: 'contas_ia', workspaceId: ws })
      } else if (!recusa && nossa) {
        db.updateAiAccount(conta.id, { estado: 'active', motivo: null })
        avisa(ws, { tipo: 'contas_ia', workspaceId: ws })
      }
    }
  }
  const conferidaEm = new Map<Id, number>()
  const confereLogins = (ws: Id) => {
    for (const conta of db.aiAccounts(ws)) {
      const login = conta.provedor === 'claude-code' || (conta.provedor === 'codex' && !conta.ultimos4)
      if (!login || conta.estado === 'disabled') continue
      if (Date.now() - (conferidaEm.get(conta.id) ?? 0) < 10 * 60_000) continue
      conferidaEm.set(conta.id, Date.now())
      const pasta = pastaDaConta(cfg.DATA_DIR, conta.id)
      const confere: Promise<{ logado: boolean; incerto?: boolean; motivo?: string }> =
        conta.provedor === 'codex' ? loginsCodex().status(pasta) : loginsClaude.status(pasta)
      void confere.then((st) => {
        if (st.incerto) return
        const atual = db.aiAccount(conta.id)
        if (!atual || atual.removidaEm) return
        if (!st.logado && atual.estado !== 'invalid')
          db.updateAiAccount(conta.id, { estado: 'invalid', limiteAte: null, motivo: st.motivo ?? null })
        else if (st.logado && atual.estado === 'invalid') db.updateAiAccount(conta.id, { estado: 'active' })
        else return
        avisa(ws, { tipo: 'contas_ia', workspaceId: ws })
      })
    }
  }
  relogios.aCada(purgaContas, 60_000)

  const ultimos4De = (credencial?: string) =>
    credencial && credencial.length >= 12 ? credencial.slice(-4) : ''
  const exigeVagaConta = (workspaceId: Id) => {
    if (db.aiAccounts(workspaceId).length >= cfg.MAX_CONTAS_IA)
      throw new RequestError(
        409,
        'Each space can have up to {max} AI accounts. Remove one before adding another.',
        { max: cfg.MAX_CONTAS_IA },
      )
  }
  const eventoConta = (c: Context<{ Variables: Vars }>, tipo: string, resumo: string, contaId: Id) =>
    db.register({
      workspaceId: c.get('workspace').id,
      tipo,
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo,
      dados: { contaId },
    })
  const esquemaConta = z.object({
    provedor: z.enum(PROVEDORES_CONTA),
    apelido: z.string().trim().min(1).max(80),
    email: z.string().trim().max(200).default(''),
    plano: z.string().trim().max(80).default(''),
    credencial: z.string().trim().min(1).max(20_000).optional(),
    runtime: z.enum(['ollama', 'lmstudio', 'outro']).optional(),
    enderecoBase: z.string().trim().max(500).optional(),
    modelo: z.string().trim().max(120).optional(),
  })
  const recusaEndereco = (v: string) => recusaEnderecoLocal(v, { redePrivada: cfg.CONTAS_IA_REDE_PRIVADA })

  w.get('/ai-accounts', (c) => {
    exige(c, 'chaves.ia')
    purgaContas()
    confereLogins(c.get('workspace').id)
    confereEnderecosContasIa(c.get('workspace').id)
    return c.json(db.aiAccounts(c.get('workspace').id))
  })

  w.post('/ai-accounts/claude/sign-in', async (c) => {
    exige(c, 'chaves.ia')
    const ws = c.get('workspace')
    const b = await body(c, z.object({ contaId: z.string().max(80).optional() }))
    if (b.contaId) {
      const conta = ofWs(db.aiAccount(b.contaId), ws)
      if (conta.removidaEm || conta.provedor !== 'claude-code') throw new RequestError(404, 'Not found.')
    } else exigeVagaConta(ws.id)
    try {
      const e = await loginsClaude.comeca(ws.id, c.get('pessoa').id, b.contaId ?? null)
      return c.json({ id: e.id, url: e.url, estado: e.estado }, 201)
    } catch (erro) {
      throw RequestError.from(409, erro)
    }
  })

  const entradaDe = (c: Context<{ Variables: Vars }>) => {
    const e = loginsClaude.entrada(c.req.param('entrada') ?? '')
    if (!e || e.workspaceId !== c.get('workspace').id || e.pessoaId !== c.get('pessoa').id)
      throw new RequestError(404, 'That sign-in no longer exists. Start again.')
    return e
  }

  w.get('/ai-accounts/claude/logins/:entrada', (c) => {
    exige(c, 'chaves.ia')
    const e = entradaDe(c)
    return c.json({ id: e.id, url: e.url, estado: e.estado, erro: e.erro ? tr(c, e.erro) : null })
  })

  w.delete('/ai-accounts/claude/logins/:entrada', (c) => {
    exige(c, 'chaves.ia')
    loginsClaude.cancela(entradaDe(c).id)
    return c.json({ ok: true })
  })

  w.post('/ai-accounts/claude/logins/:entrada/code', async (c) => {
    exige(c, 'chaves.ia')
    const ws = c.get('workspace')
    const e = entradaDe(c)
    const b = await body(
      c,
      z.object({ codigo: z.string().min(1).max(2000), apelido: z.string().trim().min(1).max(80).optional() }),
    )
    let feita: Entrada
    try {
      feita = await loginsClaude.codigo(e.id, b.codigo)
    } catch (erro) {
      throw RequestError.from(400, erro)
    }
    if (feita.estado !== 'pronta' || !feita.status)
      throw new RequestError(400, feita.erro ?? 'The sign-in failed.')
    const email = feita.status.email ?? ''
    const repetida = email
      ? db
          .aiAccounts(ws.id)
          .find(
            (x) =>
              x.provedor === 'claude-code' &&
              x.id !== feita.contaId &&
              x.email.toLowerCase() === email.toLowerCase(),
          )
      : undefined
    if (repetida) {
      if (!feita.contaId) await loginsClaude.remove(feita.pasta)
      loginsClaude.fecha(e.id)
      throw new RequestError(409, 'That Claude account is already connected as {name}.', {
        name: repetida.apelido,
      })
    }
    let conta: AiAccount
    if (feita.contaId) {
      conta = db.updateAiAccount(feita.contaId, {
        estado: 'active',
        limiteAte: null,
        ...(email ? { email } : {}),
        ...(feita.status.plano ? { plano: feita.status.plano } : {}),
      }) as AiAccount
      eventoConta(c, 'conta_ia.entrou', `Signed in again to the Claude account ${conta.apelido}`, conta.id)
    } else {
      const base = b.apelido || (email ? `Claude ${email.split('@')[0]}` : 'Claude')
      let apelido = base
      for (
        let i = 2;
        db.aiAccounts(ws.id).some((x) => x.apelido.toLowerCase() === apelido.toLowerCase());
        i++
      )
        apelido = `${base} ${i}`
      conta = db.createAiAccount({
        ...(feita.reservada ? { id: feita.reservada } : {}),
        workspaceId: ws.id,
        provedor: 'claude-code',
        apelido,
        email,
        plano: feita.status.plano ?? '',
        ultimos4: '',
        criadoPor: c.get('pessoa').id,
      })
      loginsClaude.fixaPasta(e.id, conta.id)
      eventoConta(c, 'conta_ia.criada', `Connected the Claude account ${conta.apelido}`, conta.id)
    }
    loginsClaude.fecha(e.id)
    conferidaEm.set(conta.id, Date.now())
    avisa(ws.id, { tipo: 'contas_ia', workspaceId: ws.id })
    return c.json(conta, feita.contaId ? 200 : 201)
  })

  w.get('/ai-accounts/local', async (c) => {
    exige(c, 'chaves.ia')
    const runtimes = await descobreRuntimes(buscaLocal ? { busca: buscaLocal } : {})
    return c.json({ runtimes })
  })

  const esquemaTesteLocal = z.object({
    base: z.string().trim().max(500),
    modelo: z.string().trim().min(1).max(120),
  })
  w.post('/ai-accounts/local/test', async (c) => {
    exige(c, 'chaves.ia')
    const b = await body(c, esquemaTesteLocal)
    if (recusaEnderecoLocal(b.base, { redePrivada: false }))
      throw new RequestError(400, 'The test only works for a model on this machine (127.0.0.1).')
    const capacidade = await testaCapacidade(b.base, b.modelo, buscaLocal ? { busca: buscaLocal } : {})
    return c.json({ capacidade })
  })

  w.post('/ai-accounts', async (c) => {
    exige(c, 'chaves.ia')
    const ws = c.get('workspace')
    const b = await body(c, esquemaConta)
    if (b.provedor === 'claude-code')
      throw new RequestError(
        400,
        'A Claude account signs in through Anthropic login: use Add account › Claude account.',
      )
    if ((b.provedor === 'anthropic' || b.provedor === 'openai' || b.provedor === 'codex') && !b.credencial)
      throw new RequestError(400, 'The account key is missing.')
    if (b.provedor === 'ollama') {
      if (!b.enderecoBase) throw new RequestError(400, 'The local model address is missing.')
      const recusa = recusaEndereco(b.enderecoBase)
      if (recusa) throw new RequestError(400, recusa)
    } else if (b.provedor === 'openai' && b.enderecoBase) {
      const recusa = recusaEnderecoNuvem(b.enderecoBase, { redePrivada: cfg.CONTAS_IA_REDE_PRIVADA })
      if (recusa) throw new RequestError(400, recusa)
      if (b.runtime || b.modelo)
        throw new RequestError(400, 'Runtime and model only apply to a local account.')
    } else if (b.enderecoBase || b.runtime || b.modelo)
      throw new RequestError(400, 'Address, runtime and model only apply to a local account.')
    if (db.aiAccounts(ws.id).some((x) => x.apelido.toLowerCase() === b.apelido.toLowerCase()))
      throw new RequestError(409, 'An account named {name} already exists.', { name: b.apelido })
    exigeVagaConta(ws.id)
    const { credencial, enderecoBase, ...resto } = b
    const conta = db.createAiAccount({
      workspaceId: ws.id,
      ...resto,
      ...(enderecoBase ? { enderecoBase: enderecoBase.replace(/\/+$/, '') } : {}),
      ultimos4: ultimos4De(credencial),
      criadoPor: c.get('pessoa').id,
    })
    if (credencial) db.saveSecret(ws.id, nomeSegredoConta(conta.id), await cifra.cifra(credencial))
    await carregaChaves(ws.id)
    eventoConta(c, 'conta_ia.criada', `Added the AI account ${conta.apelido}`, conta.id)
    avisa(ws.id, { tipo: 'contas_ia', workspaceId: ws.id })
    return c.json(conta, 201)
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
    const conta = ofWs(db.aiAccount(c.req.param('id')), ws)
    if (conta.removidaEm) throw new RequestError(404, 'Not found.')
    const b = await body(
      c,
      z.object({
        apelido: esquemaConta.shape.apelido.optional(),
        email: esquemaConta.shape.email.optional(),
        plano: esquemaConta.shape.plano.optional(),
        estado: listAcceptingOld('ai_accounts.state', ['active', 'disabled']).optional(),
      }),
    )
    if (
      b.apelido &&
      db
        .aiAccounts(ws.id)
        .some((x) => x.id !== conta.id && x.apelido.toLowerCase() === b.apelido?.toLowerCase())
    )
      throw new RequestError(409, 'An account named {name} already exists.', { name: b.apelido })
    if (b.estado === 'active' && conta.estado === 'invalid' && ehMotivoDoEndereco(conta.motivo))
      throw new RequestError(409, MOTIVO_ENDERECO_CONTA)
    if (b.estado === 'active' && conta.estado === 'invalid')
      throw new RequestError(
        409,
        "This account's credential is no longer valid. Replace the credential to reactivate it.",
      )
    const nova = db.updateAiAccount(conta.id, b)
    eventoConta(c, 'conta_ia.alterada', `Changed the AI account ${conta.apelido}`, conta.id)
    avisa(ws.id, { tipo: 'contas_ia', workspaceId: ws.id })
    return c.json(nova)
  })

  w.put('/ai-accounts/:id/credential', async (c) => {
    exige(c, 'chaves.ia')
    const ws = c.get('workspace')
    const conta = ofWs(db.aiAccount(c.req.param('id')), ws)
    if (conta.removidaEm) throw new RequestError(404, 'Not found.')
    if (conta.provedor === 'claude-code' || (conta.provedor === 'ollama' && !conta.enderecoBase))
      throw new RequestError(400, 'This account does not use a key.')
    const b = await body(c, z.object({ credencial: esquemaConta.shape.credencial.unwrap() }))
    db.saveSecret(ws.id, nomeSegredoConta(conta.id), await cifra.cifra(b.credencial))
    const nova = db.swapAiAccountCredential(conta.id, ultimos4De(b.credencial))
    await carregaChaves(ws.id)
    eventoConta(
      c,
      'conta_ia.credencial_trocada',
      `Replaced the credential of the AI account ${conta.apelido}`,
      conta.id,
    )
    avisa(ws.id, { tipo: 'contas_ia', workspaceId: ws.id })
    return c.json(nova)
  })

  w.delete('/ai-accounts/:id', (c) => {
    exige(c, 'chaves.ia')
    const ws = c.get('workspace')
    const conta = ofWs(db.aiAccount(c.req.param('id')), ws)
    if (conta.removidaEm) throw new RequestError(404, 'Not found.')
    db.removeAiAccount(conta.id)
    eventoConta(c, 'conta_ia.removida', `Removed the AI account ${conta.apelido}`, conta.id)
    avisa(ws.id, { tipo: 'contas_ia', workspaceId: ws.id })
    return c.json({ ok: true, voltaAte: Date.now() + VOLTA_CONTA_MS })
  })

  w.post('/ai-accounts/:id/restore', (c) => {
    exige(c, 'chaves.ia')
    const ws = c.get('workspace')
    const conta = ofWs(db.aiAccount(c.req.param('id')), ws)
    if (!conta.removidaEm || conta.removidaEm < Date.now() - VOLTA_CONTA_MS)
      throw new RequestError(404, 'Not found.')
    exigeVagaConta(ws.id)
    const volta = db.restoreAiAccount(conta.id)
    eventoConta(c, 'conta_ia.restaurada', `Brought back the AI account ${conta.apelido}`, conta.id)
    avisa(ws.id, { tipo: 'contas_ia', workspaceId: ws.id })
    return c.json(volta)
  })

  return { confereEnderecosContasIa }
}
