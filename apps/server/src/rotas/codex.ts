import { codexBin, installedCodex } from '@broto/config'
import type { AiAccount } from '@broto/types'
import type { Context } from 'hono'
import { z } from 'zod'
import { instalaCodex, TAMANHO_DO_CODEX_MB } from '../ferramentaCodex'
import type { RouteContext } from '../http/context'
import { tr } from '../http/language'
import { body, ofWs, RequestError, type Vars } from '../http/request'
import { loginsCodexDe } from '../loginCodex'
import { registroDoNpm, VersoesClaudeCode } from '../versaoClaudeCode'

export function rotas({ w, cfg, db, avisa, exige }: RouteContext) {
  const logins = () => loginsCodexDe({ bin: codexBin(cfg), dataDir: cfg.DATA_DIR })
  const versoesPorBin = new Map<string, VersoesClaudeCode>()
  const versoes = () => {
    const bin = codexBin(cfg)
    let v = versoesPorBin.get(bin)
    if (!v) {
      v = new VersoesClaudeCode(bin, undefined, undefined, undefined, registroDoNpm('@openai/codex'))
      versoesPorBin.set(bin, v)
    }
    return v
  }
  let atualizando = false
  let instalando = false

  const entradaDe = (c: Context<{ Variables: Vars }>) => {
    const e = logins().entrada(c.req.param('entrada') ?? '')
    if (!e || e.workspaceId !== c.get('workspace').id || e.pessoaId !== c.get('pessoa').id)
      throw new RequestError(404, 'That sign-in no longer exists. Start again.')
    return e
  }
  const registra = (c: Context<{ Variables: Vars }>, tipo: string, resumo: string, contaId: string) =>
    db.register({
      workspaceId: c.get('workspace').id,
      tipo,
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo,
      dados: { contaId },
    })

  w.post('/ai-accounts/codex/sign-in', async (c) => {
    exige(c, 'chaves.ia')
    const ws = c.get('workspace')
    const b = await body(c, z.object({ contaId: z.string().max(80).optional() }))
    if (b.contaId) {
      const conta = ofWs(db.aiAccount(b.contaId), ws)
      if (conta.removidaEm || conta.provedor !== 'codex') throw new RequestError(404, 'Not found.')
    } else if (db.aiAccounts(ws.id).length >= cfg.MAX_CONTAS_IA)
      throw new RequestError(
        409,
        'Each space can have up to {max} AI accounts. Remove one before adding another.',
        { max: cfg.MAX_CONTAS_IA },
      )
    try {
      const e = await logins().comeca(ws.id, c.get('pessoa').id, b.contaId ?? null)
      return c.json({ id: e.id, url: e.url, codigo: e.codigo, estado: e.estado }, 201)
    } catch (erro) {
      throw RequestError.from(409, erro)
    }
  })

  w.get('/ai-accounts/codex/logins/:entrada', (c) => {
    exige(c, 'chaves.ia')
    const e = entradaDe(c)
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
    logins().cancela(entradaDe(c).id)
    return c.json({ ok: true })
  })

  w.post('/ai-accounts/codex/logins/:entrada/complete', async (c) => {
    exige(c, 'chaves.ia')
    const ws = c.get('workspace')
    const e = entradaDe(c)
    const b = await body(c, z.object({ apelido: z.string().trim().min(1).max(80).optional() }))
    if (e.estado !== 'pronta') throw new RequestError(409, e.erro ?? 'The sign-in has not finished yet.')
    let conta: AiAccount
    if (e.contaId) {
      conta = db.updateAiAccount(e.contaId, { estado: 'active', limiteAte: null, motivo: null }) as AiAccount
      registra(c, 'conta_ia.entrou', `Signed in again to the Codex account ${conta.apelido}`, conta.id)
    } else {
      const base = b.apelido || 'Codex'
      let apelido = base
      for (
        let i = 2;
        db.aiAccounts(ws.id).some((x) => x.apelido.toLowerCase() === apelido.toLowerCase());
        i++
      )
        apelido = `${base} ${i}`
      conta = db.createAiAccount({
        workspaceId: ws.id,
        provedor: 'codex',
        apelido,
        email: '',
        plano: 'ChatGPT',
        ultimos4: '',
        criadoPor: c.get('pessoa').id,
      })
      logins().fixaPasta(e.id, conta.id)
      registra(c, 'conta_ia.criada', `Connected the Codex account ${conta.apelido}`, conta.id)
    }
    logins().fecha(e.id)
    avisa(ws.id, { tipo: 'contas_ia', workspaceId: ws.id })
    return c.json(conta, e.contaId ? 200 : 201)
  })

  w.get('/codex/installation', (c) =>
    c.json({ instalado: installedCodex(cfg), instalando, tamanhoMb: TAMANHO_DO_CODEX_MB }),
  )

  w.post('/codex/install', async (c) => {
    exige(c, 'chaves.ia')
    if (installedCodex(cfg))
      return c.json({ instalado: true, instalando: false, tamanhoMb: TAMANHO_DO_CODEX_MB })
    if (instalando) throw new RequestError(409, 'Codex is already installing.')
    instalando = true
    try {
      await instalaCodex(cfg.DATA_DIR)
    } catch (e) {
      throw RequestError.from(502, e)
    } finally {
      instalando = false
    }
    db.register({
      workspaceId: c.get('workspace').id,
      tipo: 'codex.instalado',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: 'Installed Codex on this server',
      dados: {},
    })
    return c.json({ instalado: installedCodex(cfg), instalando: false, tamanhoMb: TAMANHO_DO_CODEX_MB })
  })

  w.get('/codex/version', async (c) => c.json(await versoes().estado()))

  w.post('/codex/update', async (c) => {
    exige(c, 'chaves.ia')
    if (atualizando) throw new RequestError(409, 'Codex is already updating.')
    atualizando = true
    try {
      return c.json(await versoes().atualiza())
    } catch (e) {
      throw RequestError.from(502, e)
    } finally {
      atualizando = false
    }
  })
}
