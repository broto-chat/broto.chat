import { createHash, timingSafeEqual } from 'node:crypto'
import { resolveTxt } from 'node:dns/promises'
import type { Banco } from '@broto/db'
import type { Id, Pessoa, Workspace } from '@broto/tipos'
import { SAML, ValidateInResponseTo } from '@node-saml/node-saml'
import type { Context, Env, Hono } from 'hono'
import { deleteCookie, getCookie, setCookie } from 'hono/cookie'
import { z } from 'zod'
import { abreSessao, hashSenha, pessoaDoPedido } from '../auth'
import type { Cifra } from '../cifra'
import { Falha } from '../falha'
import type { Contexto } from '../http/contexto'
import { tr, trErro } from '../http/idioma'
import { corpo, ErroPedido } from '../http/pedido'
import { SEGREDO_SSO, workspacesDoDominio } from '../rotasSso'
import { aleatorio, descobre, dominioDe, Pendentes, pkce, verificaIdToken } from '../sso'

function rotasSso<E extends Env>({ app, db, cifra, publico, seguro, avisa }: OpcoesSso<E>) {
  const pendentes = new Pendentes()
  const ligandoSaml = new Map<string, { workspaceId: Id; pessoaId: Id; ate: number }>()
  const volta = (ws: Id) => `${publico}/api/sso/${ws}/volta`
  const erroNaTela = (texto: string) => `${publico}/entrar?erro=${encodeURIComponent(texto)}`

  const donoDaConta = (ws: Workspace, email: string) => {
    const d = dominioDe(email.trim().toLowerCase())
    return !!d && db.donoDoDominioSso(d) === ws.id
  }

  const entra = async (
    ws: Workspace,
    quem: { email: string; nome: string; grupos: string[]; via: string; origem: string; sujeito: string },
  ): Promise<Pessoa> => {
    const sso = ws.ajustes.sso
    const email = quem.email.trim().toLowerCase()
    const ligada = db.pessoaDoSso(ws.id, quem.origem, quem.sujeito)
    let pessoa: Pessoa | null = ligada ? db.pessoa(ligada) : null
    if (pessoa && !donoDaConta(ws, pessoa.email))
      throw new Falha('the domain of {email} no longer belongs to this workspace', { email: pessoa.email })
    if (!pessoa) {
      const dominio = dominioDe(email)
      if (!sso.dominios.includes(dominio))
        throw new Falha('{email} is not from a domain of this workspace', { email })
      if (db.donoDoDominioSso(dominio) !== ws.id)
        throw new Falha('the domain {domain} has not been proven by this workspace yet', { domain: dominio })
      const existente = db.pessoaPorEmail(email)
      if (existente) {
        if (!db.contaSso(ws.id, existente.id)?.dona) throw new Falha(LIGUE_O_SSO)
        pessoa = {
          id: existente.id,
          email: existente.email,
          nome: existente.nome,
          criadoEm: existente.criadoEm,
        }
        db.ligaSso(ws.id, pessoa.id, { origem: quem.origem, sujeito: quem.sujeito, dona: true })
      } else {
        if (!sso.provisionar) throw new Falha('Ask whoever manages the workspace for an invitation.')
        pessoa = db.criaPessoa(
          email,
          quem.nome || email.split('@')[0] || email,
          await hashSenha(aleatorio(32)),
        )
        db.ligaSso(ws.id, pessoa.id, { origem: quem.origem, sujeito: quem.sujeito, dona: true })
      }
    }
    if (!db.cargo(ws.id, pessoa.id)) {
      if (!sso.provisionar) throw new Falha('Ask whoever manages the workspace for an invitation.')
      db.adicionaMembro(ws.id, pessoa.id, sso.cargoPadrao)
      db.registra({
        workspaceId: ws.id,
        tipo: 'pessoa.entrou',
        atorTipo: 'pessoa',
        atorId: pessoa.id,
        resumo: `${pessoa.nome} joined through ${quem.via}`,
        dados: { email: pessoa.email },
      })
    }
    const grupos = new Set(quem.grupos)
    const m = db.membro(ws.id, pessoa.id)
    if (m && grupos.size) {
      const cargos = new Set(m.cargos)
      const setores = new Set(m.setores)
      for (const g of sso.grupos) {
        if (!grupos.has(g.grupo)) continue
        if (g.cargoTimeId) cargos.add(g.cargoTimeId)
        if (g.setorId) setores.add(g.setorId)
      }
      db.mudaCargosDoMembro(ws.id, pessoa.id, [...cargos])
      db.mudaVisaoDoMembro(ws.id, pessoa.id, { setores: [...setores] })
    }
    avisa(ws.id, { tipo: 'membros' })
    return pessoa
  }

  const liga = (ws: Workspace, pessoaId: Id, quem: { email: string; origem: string; sujeito: string }) => {
    const p = db.pessoa(pessoaId)
    if (!p || !db.cargo(ws.id, p.id)) throw new Falha('You are not in this workspace.')
    if (!donoDaConta(ws, p.email)) throw new Falha(SO_DO_DOMINIO)
    if (p.email.toLowerCase() !== quem.email.trim().toLowerCase())
      throw new Falha('the provider confirmed {providerEmail}, but your account is {accountEmail}', {
        providerEmail: quem.email,
        accountEmail: p.email,
      })
    if (!quem.origem || !quem.sujeito) throw new Falha('the provider did not say who you are')
    db.ligaSso(ws.id, p.id, { origem: quem.origem, sujeito: quem.sujeito, dona: false })
    db.registra({
      workspaceId: ws.id,
      tipo: 'pessoa.sso_ligado',
      atorTipo: 'pessoa',
      atorId: p.id,
      resumo: `${p.nome} turned on SSO on the account`,
      dados: { email: p.email },
    })
  }
  const quemLiga = (c: Context, ws: Workspace) => {
    const site = c.req.header('sec-fetch-site')
    if (site && site !== 'same-origin') throw new ErroLigar(403, 'Ask from the broto screen.')
    const p = pessoaDoPedido(c, db)
    if (!p || !db.cargo(ws.id, p.id))
      throw new ErroLigar(401, 'Sign in with your password before turning on SSO.')
    if (!donoDaConta(ws, p.email)) throw new ErroLigar(403, SO_DO_DOMINIO)
    return p
  }
  const ligadoNaTela = (ws: Id) => `${publico}/w/${ws}?sso=ligado`

  const acs = (ws: Id) => `${publico}/api/sso/${ws}/saml/acs`
  const spId = (ws: Id) => `${publico}/api/sso/${ws}/saml/metadata`
  const samls = new Map<Id, { chave: string; saml: SAML }>()
  const samlDo = (ws: Workspace) => {
    const a = ws.ajustes.sso.saml
    const chave = `${a.entrada}|${a.emissor}|${a.certificado}`
    const ja = samls.get(ws.id)
    if (ja?.chave === chave) return ja.saml
    const saml = new SAML({
      entryPoint: a.entrada,
      issuer: spId(ws.id),
      callbackUrl: acs(ws.id),
      audience: spId(ws.id),
      idpCert: a.certificado,
      ...(a.emissor ? { idpIssuer: a.emissor } : {}),
      wantAssertionsSigned: true,
      wantAuthnResponseSigned: false,
      validateInResponseTo: ValidateInResponseTo.always,
      requestIdExpirationPeriodMs: 10 * 60_000,
      acceptedClockSkewMs: 60_000,
      identifierFormat: 'urn:oasis:names:tc:SAML:1.1:nameid-format:emailAddress',
    })
    samls.set(ws.id, { chave, saml })
    return saml
  }
  const samlPronto = (ws: Workspace | null) =>
    ws?.ajustes.sso.ativo &&
    ws.ajustes.sso.protocolo === 'saml' &&
    ws.ajustes.sso.saml.entrada &&
    ws.ajustes.sso.saml.certificado

  app.get('/api/sso/:ws/saml/metadata', (c) => {
    const ws = db.workspace(c.req.param('ws'))
    if (!ws) return c.text(tr(c, 'Workspace not found.'), 404)
    const saml = new SAML({ issuer: spId(ws.id), callbackUrl: acs(ws.id), idpCert: 'x' })
    c.header('content-type', 'application/samlmetadata+xml')
    return c.body(saml.generateServiceProviderMetadata(null, null))
  })

  const comecaSaml = async (c: Context, ws: Workspace, pessoaId?: Id) => {
    const t = aleatorio(24)
    let relay = `entrar:${t}`
    if (pessoaId) {
      const agora = Date.now()
      for (const [k, v] of ligandoSaml) if (v.ate < agora) ligandoSaml.delete(k)
      ligandoSaml.set(t, { workspaceId: ws.id, pessoaId, ate: agora + 10 * 60_000 })
      relay = `ligar:${t}`
    }
    setCookie(c, cookieSaml(t), t, {
      httpOnly: true,
      secure: seguro,
      ...(seguro ? { sameSite: 'None' as const } : {}),
      path: `/api/sso/${ws.id}/saml`,
      maxAge: 600,
    })
    return samlDo(ws).getAuthorizeUrlAsync(relay, undefined, {})
  }

  app.get('/api/sso/:ws/saml/inicio', async (c) => {
    const ws = db.workspace(c.req.param('ws'))
    if (!ws || !samlPronto(ws)) return c.redirect(erroNaTela(tr(c, 'SSO through SAML is not turned on.')))
    try {
      return c.redirect(await comecaSaml(c, ws))
    } catch (e) {
      return c.redirect(erroNaTela(tr(c, 'Could not reach the provider: {reason}', { reason: e as Error })))
    }
  })

  app.post('/api/sso/:ws/saml/acs', async (c) => {
    const ws = db.workspace(c.req.param('ws'))
    if (!ws || !samlPronto(ws)) return c.redirect(erroNaTela(tr(c, 'SSO through SAML is not turned on.')))
    try {
      const form = await c.req.parseBody()
      const resposta = typeof form.SAMLResponse === 'string' ? form.SAMLResponse : ''
      if (!resposta) throw new Falha('the provider did not send the response')
      const { profile } = await samlDo(ws).validatePostResponseAsync({ SAMLResponse: resposta })
      if (!profile) throw new Falha('response without a user')
      const attr = (profile.attributes ?? {}) as Record<string, unknown>
      const lista = (v: unknown) => (Array.isArray(v) ? v.map(String) : v ? [String(v)] : [])
      const um = (...nomes: string[]) => nomes.map((n) => lista(attr[n] ?? profile[n])[0]).find(Boolean) ?? ''
      const email =
        um('email', 'mail', 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/emailaddress') ||
        (profile.nameID?.includes('@') ? profile.nameID : '')
      const nome = um('displayName', 'name', 'http://schemas.xmlsoap.org/ws/2005/05/identity/claims/name')
      const grupos = [
        ...lista(attr.groups),
        ...lista(attr.memberOf),
        ...lista(attr['http://schemas.microsoft.com/ws/2008/06/identity/claims/groups']),
        ...lista(attr['http://schemas.microsoft.com/ws/2008/06/identity/claims/role']),
      ]
      const origem = origemSaml(ws.ajustes.sso.saml.entrada, ws.ajustes.sso.saml.certificado)
      const sujeito = profile.nameID ?? ''
      const relay = typeof form.RelayState === 'string' ? form.RelayState : ''
      const [tipo = '', t = ''] = relay.split(':')
      const preso = t ? (getCookie(c, cookieSaml(t)) ?? '') : ''
      if (t) deleteCookie(c, cookieSaml(t), { path: `/api/sso/${ws.id}/saml` })
      if (!preso || !iguais(preso, t) || (tipo !== 'entrar' && tipo !== 'ligar'))
        throw new Falha('the sign-in did not start in this browser. Start again from the sign-in screen')
      if (tipo === 'ligar') {
        const l = ligandoSaml.get(t)
        ligandoSaml.delete(t)
        if (!l || l.ate < Date.now() || l.workspaceId !== ws.id)
          throw new Falha('the request to connect expired')
        liga(ws, l.pessoaId, { email, origem, sujeito })
        return c.redirect(ligadoNaTela(ws.id))
      }
      const pessoa = await entra(ws, { email, nome, grupos, via: 'SSO (SAML)', origem, sujeito })
      abreSessao(c, db, pessoa, seguro)
      return c.redirect(`${publico}/w/${ws.id}`)
    } catch (e) {
      return c.redirect(erroNaTela(tr(c, 'Could not sign in: {reason}', { reason: e as Error })))
    }
  })

  app.get('/api/sso/descobrir', (c) => {
    const email = c.req.query('email') ?? ''
    return c.json(
      workspacesDoDominio(db, email).map((w) => ({ id: w.id, nome: w.nome, exigir: w.ajustes.sso.exigir })),
    )
  })

  const comecaOidc = async (c: Context, ws: Workspace, pessoaId?: Id) => {
    const sso = ws.ajustes.sso
    const d = await descobre(sso.emissor)
    const { verificador, desafio } = await pkce()
    const nonce = aleatorio(16)
    const state = pendentes.guarda({
      workspaceId: ws.id,
      verificador,
      nonce,
      ...(pessoaId ? { pessoaId } : {}),
    })
    setCookie(c, cookieSso(state), state, {
      httpOnly: true,
      sameSite: 'Lax',
      secure: seguro,
      path: '/api/sso',
      maxAge: 600,
    })
    const u = new URL(d.authorization_endpoint)
    u.search = new URLSearchParams({
      response_type: 'code',
      client_id: sso.clienteId,
      redirect_uri: volta(ws.id),
      scope: 'openid email profile',
      state,
      nonce,
      code_challenge: desafio,
      code_challenge_method: 'S256',
      ...(c.req.query('email') ? { login_hint: String(c.req.query('email')) } : {}),
    }).toString()
    return u.toString()
  }
  const oidcPronto = (ws: Workspace | null) =>
    !!ws?.ajustes.sso.ativo && !!ws.ajustes.sso.emissor && !!ws.ajustes.sso.clienteId

  app.get('/api/sso/:ws/inicio', async (c) => {
    const ws = db.workspace(c.req.param('ws'))
    if (ws && ws.ajustes.sso.protocolo === 'saml')
      return c.redirect(`${publico}/api/sso/${ws.id}/saml/inicio`)
    if (!ws || !oidcPronto(ws)) return c.redirect(erroNaTela(tr(c, 'SSO is not turned on.')))
    try {
      return c.redirect(await comecaOidc(c, ws))
    } catch (e) {
      return c.redirect(erroNaTela(tr(c, 'Could not reach the provider: {reason}', { reason: e as Error })))
    }
  })

  app.post('/api/sso/:ws/ligar', async (c) => {
    const ws = db.workspace(c.req.param('ws'))
    if (!ws) return c.json({ erro: tr(c, 'Workspace not found.') }, 404)
    const saml = ws.ajustes.sso.protocolo === 'saml'
    if (saml ? !samlPronto(ws) : !oidcPronto(ws)) return c.json({ erro: tr(c, 'SSO is not turned on.') }, 400)
    try {
      const p = quemLiga(c, ws)
      return c.json({ url: saml ? await comecaSaml(c, ws, p.id) : await comecaOidc(c, ws, p.id) })
    } catch (e) {
      if (e instanceof ErroLigar) return c.json({ erro: trErro(c, e) }, e.status)
      return c.json({ erro: tr(c, 'Could not reach the provider: {reason}', { reason: e as Error }) }, 502)
    }
  })

  app.get('/api/sso/:ws/volta', async (c) => {
    const state = c.req.query('state') ?? ''
    const preso = getCookie(c, cookieSso(c.req.query('state') ?? '')) ?? ''
    if (!state || !preso || !iguais(preso, state))
      return c.redirect(erroNaTela(tr(c, 'The sign-in expired. Try again.')))
    deleteCookie(c, cookieSso(c.req.query('state') ?? ''), { path: '/api/sso' })
    const p = pendentes.pega(state)
    if (!p || p.workspaceId !== c.req.param('ws'))
      return c.redirect(erroNaTela(tr(c, 'The sign-in expired. Try again.')))
    if (c.req.query('error'))
      return c.redirect(erroNaTela(c.req.query('error_description') ?? 'O provedor recusou o login.'))
    const ws = db.workspace(p.workspaceId)
    const sso = ws?.ajustes.sso
    if (!ws || !sso?.ativo) return c.redirect(erroNaTela(tr(c, 'SSO is not turned on.')))
    try {
      const d = await descobre(sso.emissor)
      const cifrado = db.segredo(ws.id, SEGREDO_SSO)
      const segredo = cifrado ? await cifra.decifra(cifrado) : ''
      const r = await fetch(d.token_endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: c.req.query('code') ?? '',
          redirect_uri: volta(ws.id),
          client_id: sso.clienteId,
          code_verifier: p.verificador,
          ...(segredo ? { client_secret: segredo } : {}),
        }),
        signal: AbortSignal.timeout(10_000),
      })
      if (!r.ok)
        throw new Falha('the provider answered {status} when exchanging the code', { status: r.status })
      const { id_token } = (await r.json()) as { id_token?: string }
      if (!id_token) throw new Falha('the provider did not send the id_token')
      const quem = await verificaIdToken(id_token, {
        descoberta: d,
        clienteId: sso.clienteId,
        nonce: p.nonce,
      })
      const origem = origemOidc(sso.emissor, sso.clienteId, quem.iss)
      if (p.pessoaId) {
        liga(ws, p.pessoaId, { email: quem.email ?? '', origem, sujeito: quem.sub ?? '' })
        return c.redirect(ligadoNaTela(ws.id))
      }
      const pessoa = await entra(ws, {
        email: quem.email ?? '',
        nome: quem.name || quem.preferred_username || '',
        grupos: [...(quem.groups ?? []), ...(quem.roles ?? [])],
        via: 'SSO',
        origem,
        sujeito: quem.sub ?? '',
      })
      abreSessao(c, db, pessoa, seguro)
      return c.redirect(`${publico}/w/${ws.id}`)
    } catch (e) {
      return c.redirect(erroNaTela(tr(c, 'Could not sign in: {reason}', { reason: e as Error })))
    }
  })
}

interface OpcoesSso<E extends Env> {
  app: Hono<E>
  db: Banco
  cifra: Cifra
  publico: string
  seguro: boolean
  avisa: (ws: Id, a: { tipo: 'membros' }) => void
}

const cookieSso = (state: string) => `broto_sso_${state.slice(0, 10)}`
const cookieSaml = (t: string) => `broto_saml_${t.slice(0, 10)}`

const LIGUE_O_SSO =
  'That account already exists in broto. Sign in with your password and turn on SSO in the account settings.'

const origemOidc = (emissor: string, clienteId: string, iss: string) =>
  `oidc|${emissor.replace(/\/+$/, '')}|${clienteId}|${iss}`
const origemSaml = (entrada: string, certificado: string) =>
  `saml|${entrada}|${createHash('sha256').update(certificado.replace(/\s+/g, '')).digest('hex')}`

const iguais = (a: string, b: string) => {
  const x = Buffer.from(a)
  const y = Buffer.from(b)
  return x.length === y.length && timingSafeEqual(x, y)
}

const SO_DO_DOMINIO = 'Only the workspace that proved your email domain can turn on SSO for your account.'

class ErroLigar extends Falha {
  constructor(
    readonly status: 401 | 403,
    chave: string,
  ) {
    super(chave)
  }
}

export function rotas({ w, cfg, db, cifra, relogios, txt, exige, app, seguro, avisa }: Contexto) {
  rotasSso({ app, db, cifra, publico: cfg.PUBLIC_URL, seguro, avisa: (ws, a) => avisa(ws, a) })

  w.get('/sso', (c) => {
    exige(c, 'workspace.ajustes')
    const ws = c.get('workspace')
    return c.json({
      segredoGuardado: Boolean(db.segredo(ws.id, SEGREDO_SSO)),
      volta: `${cfg.PUBLIC_URL}/api/sso/${ws.id}/volta`,
      entrar: `${cfg.PUBLIC_URL}/api/sso/${ws.id}/inicio`,
    })
  })

  const registroDoDominio = (dominio: string) => `_broto-chat.${dominio}`
  const valorDoDominio = (token: string) => `broto-chat-verificacao=${token}`
  const consultaTxt = txt ?? ((nome: string) => resolveTxt(nome))
  const dominiosDoSso = (ws: Workspace) =>
    ws.ajustes.sso.dominios.map((dominio) => {
      const x = db.dominioSso(ws.id, dominio, () => aleatorio(16))
      return {
        dominio: x.dominio,
        registro: registroDoDominio(x.dominio),
        valor: valorDoDominio(x.token),
        provado: x.provado,
      }
    })

  const faltas = new Map<string, number>()
  const reverificaDominiosSso = async () => {
    for (const x of db.dominiosProvadosSso()) {
      const chave = `${x.workspaceId}:${x.dominio}`
      let registros: string[][] | null = null
      try {
        registros = await consultaTxt(registroDoDominio(x.dominio))
      } catch (e) {
        const codigo = (e as { code?: string }).code
        if (codigo === 'ENOTFOUND' || codigo === 'ENODATA') registros = []
      }
      if (!registros) continue
      if (registros.some((partes) => partes.join('') === valorDoDominio(x.token))) {
        faltas.delete(chave)
        continue
      }
      const n = (faltas.get(chave) ?? 0) + 1
      if (n < 2) {
        faltas.set(chave, n)
        continue
      }
      faltas.delete(chave)
      db.soltaProvaDominioSso(x.workspaceId, x.dominio)
      db.registra({
        workspaceId: x.workspaceId,
        tipo: 'sso.dominio',
        atorTipo: 'sistema',
        atorId: null,
        resumo: `The TXT record of ${x.dominio} is gone: the domain no longer counts for SSO`,
        dados: { dominio: x.dominio },
      })
    }
  }
  relogios.aCada(() => void reverificaDominiosSso(), 6 * 60 * 60_000)

  w.get('/sso/dominios', (c) => {
    exige(c, 'workspace.ajustes')
    return c.json(dominiosDoSso(c.get('workspace')))
  })

  w.post('/sso/dominios/provar', async (c) => {
    exige(c, 'workspace.ajustes')
    const ws = c.get('workspace')
    const b = await corpo(c, z.object({ dominio: z.string().trim().toLowerCase().max(253) }))
    const x = dominiosDoSso(ws).find((y) => y.dominio === b.dominio)
    if (!x) throw new ErroPedido(404, "That domain is not in this workspace's SSO.")
    if (x.provado) return c.json(x)
    let registros: string[][] = []
    try {
      registros = await consultaTxt(x.registro)
    } catch {}
    if (!registros.some((partes) => partes.join('') === x.valor))
      throw new ErroPedido(
        400,
        'Could not find the TXT record {record} with {value}. DNS can take a few minutes.',
        { record: x.registro, value: x.valor },
      )
    if (!db.provaDominioSso(ws.id, x.dominio))
      throw new ErroPedido(409, 'Another workspace has already proven that domain.')
    db.registra({
      workspaceId: ws.id,
      tipo: 'sso.dominio',
      atorTipo: 'pessoa',
      atorId: c.get('pessoa').id,
      resumo: `Proved the domain ${x.dominio} for SSO`,
      dados: { dominio: x.dominio },
    })
    return c.json({ ...x, provado: true })
  })

  w.put('/sso/segredo', async (c) => {
    exige(c, 'workspace.ajustes')
    const ws = c.get('workspace')
    const b = await corpo(c, z.object({ valor: z.string().max(2000) }))
    if (b.valor) db.guardaSegredo(ws.id, SEGREDO_SSO, await cifra.cifra(b.valor))
    else db.apagaSegredo(ws.id, SEGREDO_SSO)
    db.registra({
      workspaceId: ws.id,
      tipo: 'sso.segredo',
      atorTipo: 'pessoa',
      atorId: c.get('pessoa').id,
      resumo: b.valor ? 'Saved the SSO secret' : 'Deleted the SSO secret',
      dados: {},
    })
    return c.json({ segredoGuardado: Boolean(b.valor) })
  })

  w.post('/sso/testar', async (c) => {
    exige(c, 'workspace.ajustes')
    const b = await corpo(c, z.object({ emissor: z.url() }))
    try {
      const d = await descobre(b.emissor)
      return c.json({ ok: true, emissor: d.issuer, autorizacao: d.authorization_endpoint })
    } catch (e) {
      return c.json({ ok: false, erro: trErro(c, e) })
    }
  })

  return { reverificaDominiosSso }
}
