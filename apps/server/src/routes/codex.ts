import { codexBin, installedCodex } from '@broto/config'
import type { AiAccount } from '@broto/types'
import type { Context } from 'hono'
import { z } from 'zod'
import { ClaudeCodeVersions, npmRegistry } from '../claudeCodeVersion'
import { CODEX_MB_SIZE, installCodex } from '../codexTool'
import { connectFirstAccount, reconnectAccount } from '../firstAccount'
import type { RouteContext } from '../http/context'
import { tr } from '../http/language'
import { body, ofWs, RequestError, type Vars } from '../http/request'
import { loginsCodexOf } from '../loginCodex'

export function codexRoutes({ w, cfg, db, avisa, doEscopo, exige }: RouteContext) {
  const logins = () => loginsCodexOf({ bin: codexBin(cfg), dataDir: cfg.DATA_DIR })
  const versionsByBin = new Map<string, ClaudeCodeVersions>()
  const versions = () => {
    const bin = codexBin(cfg)
    let v = versionsByBin.get(bin)
    if (!v) {
      v = new ClaudeCodeVersions(bin, undefined, undefined, undefined, npmRegistry('@openai/codex'))
      versionsByBin.set(bin, v)
    }
    return v
  }
  let updating = false
  let installing = false

  const inputOf = (c: Context<{ Variables: Vars }>) => {
    const e = logins().input(c.req.param('entrada') ?? '')
    if (!e || e.workspaceId !== c.get('workspace').id || e.pessoaId !== c.get('pessoa').id)
      throw new RequestError(404, 'That sign-in no longer exists. Start again.')
    return e
  }
  const register = (c: Context<{ Variables: Vars }>, type: string, summary: string, accountId: string) =>
    db.register({
      workspaceId: c.get('workspace').id,
      tipo: type,
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: summary,
      dados: { contaId: accountId },
    })

  w.post('/ai-accounts/codex/sign-in', async (c) => {
    exige(c, 'chaves.ia')
    const ws = c.get('workspace')
    const b = await body(c, z.object({ contaId: z.string().max(80).optional() }))
    if (b.contaId) {
      const account = ofWs(db.aiAccount(b.contaId), ws)
      if (account.removidaEm || account.provedor !== 'codex') throw new RequestError(404, 'Not found.')
    } else if (db.aiAccounts(ws.id).length >= cfg.MAX_CONTAS_IA)
      throw new RequestError(
        409,
        'Each space can have up to {max} AI accounts. Remove one before adding another.',
        { max: cfg.MAX_CONTAS_IA },
      )
    try {
      const e = await logins().start(ws.id, c.get('pessoa').id, b.contaId ?? null)
      return c.json({ id: e.id, url: e.url, codigo: e.codigo, estado: e.estado }, 201)
    } catch (error) {
      throw RequestError.from(409, error)
    }
  })

  w.get('/ai-accounts/codex/logins/:entrada', (c) => {
    exige(c, 'chaves.ia')
    const e = inputOf(c)
    return c.json({
      id: e.id,
      url: e.url,
      codigo: e.codigo,
      estado: e.estado,
      erro: e.erro ? tr(c, e.erro) : null,
    })
  })

  w.delete('/ai-accounts/codex/logins/:entrada', (c) => {
    exige(c, 'chaves.ia')
    logins().cancel(inputOf(c).id)
    return c.json({ ok: true })
  })

  w.post('/ai-accounts/codex/logins/:entrada/complete', async (c) => {
    exige(c, 'chaves.ia')
    const ws = c.get('workspace')
    const e = inputOf(c)
    const b = await body(c, z.object({ apelido: z.string().trim().min(1).max(80).optional() }))
    if (e.estado !== 'pronta') throw new RequestError(409, e.erro ?? 'The sign-in has not finished yet.')
    let account: AiAccount
    if (e.contaId) {
      account = db.updateAiAccount(e.contaId, {
        estado: 'active',
        limiteAte: null,
        motivo: null,
      }) as AiAccount
      register(c, 'conta_ia.entrou', `Signed in again to the Codex account ${account.apelido}`, account.id)
    } else {
      const base = b.apelido || 'Codex'
      let nickname = base
      for (
        let i = 2;
        db.aiAccounts(ws.id).some((x) => x.apelido.toLowerCase() === nickname.toLowerCase());
        i++
      )
        nickname = `${base} ${i}`
      account = db.createAiAccount({
        workspaceId: ws.id,
        provedor: 'codex',
        apelido: nickname,
        email: '',
        plano: 'ChatGPT',
        ultimos4: '',
        criadoPor: c.get('pessoa').id,
      })
      logins().pinFolder(e.id, account.id)
      register(c, 'conta_ia.criada', `Connected the Codex account ${account.apelido}`, account.id)
    }
    logins().close(e.id)
    const connect = e.contaId ? reconnectAccount : connectFirstAccount
    const agentesMovidos = await connect({ db, notify: avisa }, account, c.get('pessoa').id)
    avisa(ws.id, { tipo: 'contas_ia', workspaceId: ws.id })
    const seen = doEscopo(c, agentesMovidos, (a) => a.id)
    return c.json({ ...account, agentesMovidos: seen }, e.contaId ? 200 : 201)
  })

  w.get('/codex/installation', (c) =>
    c.json({ instalado: installedCodex(cfg), instalando: installing, tamanhoMb: CODEX_MB_SIZE }),
  )

  w.post('/codex/install', async (c) => {
    exige(c, 'chaves.ia')
    if (installedCodex(cfg)) return c.json({ instalado: true, instalando: false, tamanhoMb: CODEX_MB_SIZE })
    if (installing) throw new RequestError(409, 'Codex is already installing.')
    installing = true
    try {
      await installCodex(cfg.DATA_DIR)
    } catch (e) {
      throw RequestError.from(502, e)
    } finally {
      installing = false
    }
    db.register({
      workspaceId: c.get('workspace').id,
      tipo: 'codex.instalado',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: 'Installed Codex on this server',
      dados: {},
    })
    return c.json({ instalado: installedCodex(cfg), instalando: false, tamanhoMb: CODEX_MB_SIZE })
  })

  w.get('/codex/version', async (c) => c.json(await versions().state()))

  w.post('/codex/update', async (c) => {
    exige(c, 'chaves.ia')
    if (updating) throw new RequestError(409, 'Codex is already updating.')
    updating = true
    try {
      return c.json(await versions().update())
    } catch (e) {
      throw RequestError.from(502, e)
    } finally {
      updating = false
    }
  })
}
