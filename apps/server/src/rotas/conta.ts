import { openRegistration } from '@broto/config'
import {
  type Person,
  type Provider,
  READY_SKILLS,
  type Workspace,
  type WorkspaceLanguage,
} from '@broto/types'
import type { Context } from 'hono'
import { z } from 'zod'
import {
  abreSessao,
  abreSessaoDoApp,
  confereSenha,
  fechaSessao,
  hashDaSessao,
  hashDoToken,
  hashSenha,
  linkTotp,
  nomeDoNavegador,
  novoSegredoTotp,
  novoTokenPessoal,
  passoTotp,
  pessoaDoPedido,
} from '../auth'
import {
  Bilhetes,
  DURACAO_ENTRADA_LOCAL_MS,
  entradaLocalLigada,
  pedidoDoProprioComputador,
  VALIDADE_TICKET_MS,
} from '../entradaLocal'
import type { Campos } from '../falha'
import type { RouteContext } from '../http/context'
import { requestLanguage, tr, translateInLanguage } from '../http/language'
import { body, RequestError, requireJson } from '../http/request'
import { name } from '../http/schemas'
import { recusaComEspera } from '../limite'
import {
  BilhetesDePareamento,
  DURACAO_SESSAO_CELULAR_MS,
  enderecoDoPareamento,
  VALIDADE_PAREAMENTO_MS,
} from '../pareamento'
import { workspacesDoDominio } from '../rotasSso'
import { urlInsegura } from '../urlSegura'

export function rotas({
  app,
  cfg,
  db,
  cifra,
  motor,
  eu,
  seguro,
  ipDe,
  doApp,
  porIp,
  porConta,
  porVerPareamento,
  totp,
  pedidosDeSenha,
}: RouteContext) {
  const semeia = async (w: Workspace, p: Person, idioma: WorkspaceLanguage) => {
    const t = (texto: string, campos?: Campos) => translateInLanguage(idioma, texto, campos)
    db.createConversation(w.id, 'channel', 'geral', [{ tipo: 'person', id: p.id }], {
      descricao: t('Everyone on the team'),
    })
    let provedor: Provider = 'demo'
    let modelo = 'demo'
    if (cfg.ANTHROPIC_API_KEY) {
      provedor = 'anthropic'
      modelo = 'claude-sonnet-5-5'
    } else {
      const tags = await fetch(`${cfg.OLLAMA_URL}/api/tags`, { signal: AbortSignal.timeout(600) })
        .then((r) => (r.ok ? (r.json() as Promise<{ models?: { name: string }[] }>) : null))
        .catch(() => null)
      const primeiro = tags?.models?.[0]?.name
      if (primeiro) {
        provedor = 'ollama'
        modelo = primeiro
      }
    }
    const seiva = db.createAgent(w.id, {
      nome: 'Seiva',
      funcao: t('Right hand'),
      cor: 'ouro',
      instrucoes: t(
        'Help with whatever is needed. When a request belongs to another area, call the right colleague.',
      ),
      provedor,
      modelo,
      responsavelId: p.id,
    })
    db.updateWorkspace(w.id, { ajustes: { principalId: seiva.id } })
    for (const h of READY_SKILLS.slice(0, 3)) db.createSkill({ workspaceId: w.id, ...h })
    const dm = motor.direct(w.id, p.id, seiva)
    db.createMessage({
      conversaId: dm.id,
      autorTipo: 'agent',
      autorId: seiva.id,
      texto: t(
        provedor === 'demo'
          ? "Hi, {name}! I'm Seiva. I can write documents, organize tasks, schedule follow-ups and call other agents. I'm in demo mode: connect an AI provider in Settings › Providers so I can really think."
          : "Hi, {name}! I'm Seiva. I can write documents, organize tasks, schedule follow-ups and call other agents. Where do we start?",
        { name: p.nome.split(' ')[0] ?? p.nome },
      ),
    })
  }

  app.post('/api/account/signup', async (c) => {
    const b = await body(
      c,
      z.object({
        nome: name,
        email: z.email(),
        senha: z.string().min(8, 'the password needs at least 8 characters').max(200),
        workspace: z.string().trim().min(1).max(80).optional(),
        convite: z.string().optional(),
      }),
    )
    const convite = b.convite ? db.inviteByToken(b.convite) : null
    if (b.convite && !convite)
      throw new RequestError(404, 'This invitation has already been used or was canceled.')
    if (!convite && db.countPeople() > 0 && !openRegistration(cfg))
      throw new RequestError(403, 'This server only accepts new accounts by invitation.')
    if (db.personByEmail(b.email)) throw new RequestError(409, 'An account with that email already exists.')
    const p = db.createPerson(b.email, b.nome, await hashSenha(b.senha))
    if (convite) {
      db.acceptInvite(convite.token, p.id)
      db.register({
        workspaceId: convite.workspaceId,
        tipo: 'pessoa.entrou',
        atorTipo: 'person',
        atorId: p.id,
        resumo: `${p.nome} joined the workspace`,
        dados: { conviteId: convite.id },
      })
      abreSessao(c, db, p, seguro)
      return c.json({ pessoa: p, workspaces: db.workspacesOf(p.id) }, 201)
    }
    const w = db.createWorkspace(b.workspace ?? `Time de ${b.nome.split(' ')[0]}`, p.id)
    await semeia(w, p, requestLanguage(c))
    db.register({
      workspaceId: w.id,
      tipo: 'workspace.criado',
      atorTipo: 'person',
      atorId: p.id,
      resumo: `Created the workspace ${w.nome}`,
      dados: {},
    })
    abreSessao(c, db, p, seguro)
    return c.json({ pessoa: p, workspaces: db.workspacesOf(p.id) }, 201)
  })

  app.post('/api/account/sign-in', async (c) => {
    requireJson(c)
    const b = await body(c, z.object({ email: z.string(), senha: z.string(), codigo: z.string().optional() }))
    if (workspacesDoDominio(db, b.email).some((w) => w.ajustes.sso.exigir))
      throw new RequestError(403, 'This email signs in through the company login. Use “Sign in with SSO”.')
    const chaveIp = ipDe(c)
    const chaveEmail = b.email.trim().toLowerCase()
    const espera = Math.max(porIp.espera(chaveIp), porConta.espera(chaveEmail), totp.espera(chaveEmail))
    if (espera) return recusaComEspera(c, espera)
    const p = db.personByEmail(b.email)
    if (!p || !(await confereSenha(b.senha, p.senhaHash))) {
      porIp.falhou(chaveIp)
      porConta.falhou(chaveEmail)
      throw new RequestError(401, 'Email or password is incorrect.')
    }
    if (p.totp) {
      if (!b.codigo)
        return c.json(
          { erro: tr(c, 'Enter the code from your authenticator app.'), precisaCodigo: true },
          401,
        )
      const segredo = await cifra.decifra(p.totp).catch(() => '')
      const passo = passoTotp(segredo, b.codigo, Date.now(), p.totpUltimoPasso)
      if (passo === null || !db.spendTotpStep(p.id, passo)) {
        totp.falhou(chaveEmail)
        porIp.falhou(chaveIp)
        return c.json(
          { erro: tr(c, 'That code is incorrect. Use the latest one.'), precisaCodigo: true },
          401,
        )
      }
      totp.acertou(chaveEmail)
    }
    porConta.acertou(chaveEmail)
    const { senhaHash: _, totp: __, ...pessoa } = p
    abreSessao(c, db, pessoa, seguro)
    return c.json({ pessoa, workspaces: db.workspacesOf(p.id) })
  })

  app.patch('/api/account', async (c) => {
    const p = eu(c)
    const b = await body(
      c,
      z.object({
        nome: name.optional(),
        foto: z
          .string()
          .max(400_000, 'the photo must be smaller than 300 KB')
          .regex(
            /^(data:image\/(png|jpeg|webp);base64,|icone:[a-z]{1,20}:[a-z]{1,20}$)/,
            'use a PNG, JPEG or WebP image',
          )
          .nullable()
          .optional(),
        idioma: z.enum(['pt-BR', 'en', 'es']).optional(),
      }),
    )
    return c.json(db.updatePerson(p.id, b))
  })

  const confereDeNovo = async (
    c: Context,
    p: { id: string; email: string },
    senha: string,
    erro: string,
    codigo?: string,
  ) => {
    const chaveIp = ipDe(c)
    const chaveEmail = p.email.trim().toLowerCase()
    const espera = Math.max(porIp.espera(chaveIp), porConta.espera(chaveEmail), totp.espera(chaveEmail))
    if (espera) return recusaComEspera(c, espera)
    const cred = db.credentials(p.id)
    if (!cred || !(await confereSenha(senha, cred.senhaHash))) {
      porIp.falhou(chaveIp)
      porConta.falhou(chaveEmail)
      throw new RequestError(403, erro)
    }
    if (codigo !== undefined && cred.totp) {
      if (!codigo)
        return c.json(
          { erro: tr(c, 'Enter the code from your authenticator app.'), precisaCodigo: true },
          401,
        )
      const segredo = await cifra.decifra(cred.totp).catch(() => '')
      const passo = passoTotp(segredo, codigo, Date.now(), cred.totpUltimoPasso)
      if (passo === null || !db.spendTotpStep(p.id, passo)) {
        totp.falhou(chaveEmail)
        porIp.falhou(chaveIp)
        return c.json(
          { erro: tr(c, 'That code is incorrect. Use the latest one.'), precisaCodigo: true },
          401,
        )
      }
      totp.acertou(chaveEmail)
    }
    porConta.acertou(chaveEmail)
    return null
  }

  const pareamentos = new BilhetesDePareamento()
  app.post('/api/account/password', async (c) => {
    const p = eu(c)
    const b = await body(
      c,
      z.object({
        atual: z.string(),
        nova: z.string().min(8, 'the password needs at least 8 characters').max(200),
        apagarTokens: z.boolean().optional(),
        codigo: z.string().max(20).optional(),
      }),
    )
    const recusa = await confereDeNovo(c, p, b.atual, 'The current password is incorrect.', b.codigo ?? '')
    if (recusa) return recusa
    db.updatePerson(p.id, { senhaHash: await hashSenha(b.nova) })
    pedidosDeSenha.esquece(p.id)
    pareamentos.cancelaDe(p.id)
    db.closeOtherSessions(p.id, hashDaSessao(c))
    const tokensApagados = b.apagarTokens ? db.deleteTokens(p.id) : 0
    return c.json({ ok: true, tokensApagados, tokensMantidos: db.tokensAccount(p.id) })
  })

  app.delete('/api/account', async (c) => {
    const p = eu(c)
    const b = await body(
      c,
      z.object({ senha: z.string(), codigo: z.string().max(20).optional(), confirma: z.literal(true) }),
    )
    const recusa = await confereDeNovo(c, p, b.senha, 'The password is incorrect.', b.codigo ?? '')
    if (recusa) return recusa
    const presos = db.transaction(() => {
      const meus = db.workspacesOf(p.id)
      const presos = meus.filter((w) => {
        if (w.cargo !== 'owner') return false
        const m = db.members(w.id)
        return m.length > 1 && m.filter((x) => x.cargo === 'owner').length < 2
      })
      if (presos.length > 0) return presos
      for (const w of meus) {
        const m = db.members(w.id)
        if (m.length <= 1) db.deleteWorkspace(w.id)
        else {
          db.removeMember(w.id, p.id)
          db.register({
            workspaceId: w.id,
            tipo: 'pessoa.saiu',
            atorTipo: 'person',
            atorId: p.id,
            resumo: `${p.nome} deleted their own account`,
            dados: {},
          })
        }
      }
      db.deletePerson(p.id)
      return []
    })
    if (presos.length > 0)
      return c.json(
        {
          erro: tr(c, 'Transfer ownership of the workspaces below before deleting the account.'),
          workspaces: presos.map((w) => ({ id: w.id, nome: w.nome })),
        },
        409,
      )
    pedidosDeSenha.esquece(p.id)
    fechaSessao(c, db)
    return c.json({ ok: true })
  })

  app.get('/api/account/sessions', (c) => {
    const p = eu(c)
    return c.json(db.sessionsOf(p.id, hashDaSessao(c)))
  })

  app.delete('/api/account/sessions/:id', (c) => {
    const p = eu(c)
    if (!db.closeSessionById(p.id, c.req.param('id'))) throw new RequestError(404, 'Session not found.')
    return c.json({ ok: true })
  })

  app.post('/api/account/tokens', async (c) => {
    const p = eu(c)
    const b = await body(c, z.object({ nome: z.string().trim().min(1).max(80) }))
    const token = novoTokenPessoal()
    db.createSession(hashDoToken(token), p.id, 100 * 365 * 86_400_000, 'token', b.nome)
    return c.json({ token, urlInsegura: urlInsegura(cfg.PUBLIC_URL) }, 201)
  })

  app.post('/api/account/two-factor/start', (c) => {
    const p = eu(c)
    const segredo = novoSegredoTotp()
    return c.json({ segredo, link: linkTotp(segredo, p.email) })
  })

  app.post('/api/account/two-factor/enable', async (c) => {
    const p = eu(c)
    const b = await body(c, z.object({ segredo: z.string().min(16).max(64), codigo: z.string() }))
    if (db.credentials(p.id)?.totp)
      throw new RequestError(409, '2FA is already on. Turn it off before changing the authenticator.')
    const chave = p.email.trim().toLowerCase()
    const espera = totp.espera(chave)
    if (espera) return recusaComEspera(c, espera)
    const passo = passoTotp(b.segredo, b.codigo)
    if (passo === null) {
      totp.falhou(chave)
      throw new RequestError(400, 'That code is incorrect. Try the next one.')
    }
    totp.acertou(chave)
    db.updatePerson(p.id, { totp: await cifra.cifra(b.segredo) })
    db.spendTotpStep(p.id, passo)
    pareamentos.cancelaDe(p.id)
    return c.json(db.person(p.id))
  })

  app.post('/api/account/two-factor/disable', async (c) => {
    const p = eu(c)
    const b = await body(c, z.object({ senha: z.string(), codigo: z.string().max(20).optional() }))
    const recusa = await confereDeNovo(c, p, b.senha, 'The password is incorrect.', b.codigo ?? '')
    if (recusa) return recusa
    pareamentos.cancelaDe(p.id)
    return c.json(db.updatePerson(p.id, { totp: null }))
  })

  app.post('/api/workspaces', async (c) => {
    const p = eu(c)
    const b = await body(c, z.object({ nome: name }))
    const w = db.createWorkspace(b.nome, p.id)
    await semeia(w, p, requestLanguage(c))
    db.register({
      workspaceId: w.id,
      tipo: 'workspace.criado',
      atorTipo: 'person',
      atorId: p.id,
      resumo: `Created the workspace ${w.nome}`,
      dados: {},
    })
    return c.json(w, 201)
  })

  const bilhetes = new Bilhetes()
  const entradaLocalAberta = (c: Context) => entradaLocalLigada(cfg) && pedidoDoProprioComputador(c)
  app.post('/api/system/local-sign-in', (c) => {
    doApp(c)
    if (!entradaLocalAberta(c)) throw new RequestError(404, 'Not found.')
    return c.json({ bilhete: bilhetes.emite(), validadeS: VALIDADE_TICKET_MS / 1000 })
  })
  app.get('/api/account/sign-in-this-computer', (c) => c.json({ disponivel: entradaLocalAberta(c) }))
  app.post('/api/account/sign-in-this-computer', async (c) => {
    if (!entradaLocalAberta(c)) throw new RequestError(404, 'Not found.')
    const chaveIp = ipDe(c)
    const espera = porIp.espera(chaveIp)
    if (espera) return recusaComEspera(c, espera)
    const b = await body(c, z.object({ bilhete: z.string().min(1).max(200) }))
    const dono = bilhetes.gasta(b.bilhete) ? db.oldestPerson() : null
    if (!dono) {
      porIp.falhou(chaveIp)
      throw new RequestError(401, 'Invalid or expired ticket.')
    }
    abreSessao(c, db, dono, seguro, { duracaoMs: DURACAO_ENTRADA_LOCAL_MS, nome: 'Este computador' })
    for (const w of db.workspacesOf(dono.id))
      db.register({
        workspaceId: w.id,
        tipo: 'conta.entrada_local',
        atorTipo: 'person',
        atorId: dono.id,
        resumo: `${dono.nome} signed in on this computer, without a password`,
        dados: {
          origem: 'loopback',
          validadeH: DURACAO_ENTRADA_LOCAL_MS / 3600_000,
          ...(dono.doisFatores ? { totpPulado: true } : {}),
        },
      })
    return c.json({ pessoa: dono, workspaces: db.workspacesOf(dono.id) })
  })

  app.post('/api/account/pair-phone', (c) => {
    const p = pessoaDoPedido(c, db)
    if (!p || !hashDaSessao(c)) throw new RequestError(401, 'Sign in to your account.')
    const bilhete = pareamentos.emite(p.id)
    return c.json({
      bilhete,
      url: enderecoDoPareamento(cfg.PUBLIC_URL, bilhete),
      validadeS: VALIDADE_PAREAMENTO_MS / 1000,
    })
  })
  app.post('/api/account/pair-phone/view', async (c) => {
    requireJson(c)
    const chaveIp = ipDe(c)
    const espera = Math.max(porIp.espera(chaveIp), porVerPareamento.espera(chaveIp))
    if (espera) return recusaComEspera(c, espera)
    porVerPareamento.falhou(chaveIp)
    const b = await body(c, z.object({ bilhete: z.string().min(1).max(200) }))
    const v = pareamentos.espia(b.bilhete)
    const pessoa = v ? db.person(v.pessoaId) : null
    if (!v || !pessoa) {
      porIp.falhou(chaveIp)
      throw new RequestError(401, 'Invalid or expired ticket.')
    }
    return c.json({
      nome: pessoa.nome,
      dispositivo: nomeDoNavegador(c.req.header('user-agent') ?? ''),
      restaS: v.restaS,
      validadeDias: DURACAO_SESSAO_CELULAR_MS / 86_400_000,
    })
  })
  app.post('/api/account/pair-phone/sign-in', async (c) => {
    requireJson(c)
    const chaveIp = ipDe(c)
    const espera = porIp.espera(chaveIp)
    if (espera) return recusaComEspera(c, espera)
    const b = await body(
      c,
      z.object({
        bilhete: z.string().min(1).max(200),
        app: z.boolean().optional(),
        aparelho: z.string().trim().max(60).optional(),
      }),
    )
    const dono = pareamentos.gasta(b.bilhete)
    const pessoa = dono ? db.person(dono) : null
    if (!pessoa) {
      porIp.falhou(chaveIp)
      throw new RequestError(401, 'Invalid or expired ticket.')
    }
    const sessao = b.app
      ? abreSessaoDoApp(
          db,
          pessoa,
          DURACAO_SESSAO_CELULAR_MS,
          `broto app: ${[...(b.aparelho ?? '')].filter((ch) => ch.charCodeAt(0) >= 32 && ch.charCodeAt(0) !== 127).join('') || 'phone'}`,
        )
      : null
    if (!sessao)
      abreSessao(c, db, pessoa, seguro, {
        duracaoMs: DURACAO_SESSAO_CELULAR_MS,
        nome: `Celular: ${nomeDoNavegador(c.req.header('user-agent') ?? '')}`,
      })
    for (const w of db.workspacesOf(pessoa.id))
      db.register({
        workspaceId: w.id,
        tipo: 'conta.celular_pareado',
        atorTipo: 'person',
        atorId: pessoa.id,
        resumo: `${pessoa.nome} paired a phone by QR`,
        dados: { validadeDias: DURACAO_SESSAO_CELULAR_MS / 86_400_000, app: !!sessao },
      })
    return c.json({ pessoa, workspaces: db.workspacesOf(pessoa.id), ...(sessao ? { sessao } : {}) })
  })

  app.post('/api/account/sign-out', (c) => {
    const quem = pessoaDoPedido(c, db)
    if (quem) pareamentos.cancelaDe(quem.id)
    fechaSessao(c, db)
    return c.json({ ok: true })
  })

  app.get('/api/account', (c) => {
    const p = pessoaDoPedido(c, db)
    if (!p) return c.json({ pessoa: null, primeiroAcesso: db.countPeople() === 0 })
    const workspaces = db.workspacesOf(p.id)
    const semHttps = urlInsegura(cfg.PUBLIC_URL) && workspaces.some((w) => w.cargo === 'owner')
    return c.json({ pessoa: p, workspaces, ...(semHttps ? { semHttps: true } : {}) })
  })
}
