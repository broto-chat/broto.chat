import type { Db } from '@broto/db'
import type { Context, Env, Hono } from 'hono'
import { z } from 'zod'
import { hashSenha } from '../auth'
import type { Enviador } from '../email'
import type { Campos } from '../falha'
import type { RouteContext } from '../http/context'
import { personLanguage, tr, translateInLanguage } from '../http/language'
import { Limitador, recusaComEspera } from '../limite'
import type { PedidosDeSenha } from '../recuperaSenha'

interface OpcoesSenha<E extends Env> {
  app: Hono<E>
  db: Db
  enviador: Enviador | null
  publico: string
  pedidos: PedidosDeSenha
  ip: (c: Context) => string
  tentativas: number
  janelaMs: number
  erro: (texto: string, dados: Record<string, unknown>) => void
}

const RESPOSTA_ESQUECI = 'If that email has an account, a link to create a new password is on its way.'

function rotasSenha<E extends Env>(o: OpcoesSenha<E>) {
  const porIp = new Limitador(o.tentativas, o.janelaMs)
  const porEmail = new Limitador(3, o.janelaMs)
  const tokenPorIp = new Limitador(o.tentativas, o.janelaMs)

  o.app.post('/api/account/forgot', async (c) => {
    const b = z.object({ email: z.string().trim().max(320) }).safeParse(await c.req.json().catch(() => ({})))
    if (!b.success || !b.data.email.includes('@')) return c.json({ erro: tr(c, 'Enter your email.') }, 400)
    const ip = o.ip(c)
    const email = b.data.email.toLowerCase()
    const espera = Math.max(porIp.espera(ip), porEmail.espera(email))
    if (espera) return recusaComEspera(c, espera)
    porIp.falhou(ip)
    porEmail.falhou(email)
    const p = o.enviador ? o.db.personByEmail(email) : null
    if (p && o.enviador) {
      const token = o.pedidos.cria(p.id)
      const t = (texto: string, campos?: Campos) => translateInLanguage(personLanguage(p), texto, campos)
      o.enviador({
        para: p.email,
        assunto: t('Your new password on broto.chat'),
        texto: [
          t('Someone asked for a new password for the account {email}.', { email: p.email }),
          '',
          t('Create the password with this link. It is valid for 30 minutes and works only once:'),
          `${o.publico}/redefinir-senha#t=${token}`,
          '',
          t('Was this not you? Ignore this email. Your password stays the same.'),
        ].join('\n'),
      }).catch((e) => o.erro('esqueci a senha', { erro: (e as Error).message }))
    }
    return c.json({ ok: true, texto: tr(c, RESPOSTA_ESQUECI), email: Boolean(o.enviador) }, 202)
  })

  o.app.post('/api/account/reset', async (c) => {
    const b = z
      .object({
        token: z.string().min(1).max(200),
        senha: z.string().min(8, 'the password needs at least 8 characters').max(200),
      })
      .safeParse(await c.req.json().catch(() => ({})))
    if (!b.success) return c.json({ erro: tr(c, b.error.issues[0]?.message ?? 'Invalid request.') }, 400)
    const ip = o.ip(c)
    const espera = tokenPorIp.espera(ip)
    if (espera) return recusaComEspera(c, espera)
    const pessoaId = o.pedidos.gasta(b.data.token)
    if (!pessoaId || !o.db.person(pessoaId)) {
      tokenPorIp.falhou(ip)
      return c.json({ erro: tr(c, 'That link has expired or was already used. Ask for another.') }, 400)
    }
    o.db.updatePerson(pessoaId, { senhaHash: await hashSenha(b.data.senha) })
    o.db.closeOtherSessions(pessoaId, null)
    return c.json({ ok: true })
  })
}

export function rotas({ app, cfg, db, enviador, pedidosDeSenha, ipDe, log }: RouteContext) {
  rotasSenha({
    app,
    db,
    enviador,
    publico: cfg.PUBLIC_URL,
    pedidos: pedidosDeSenha,
    ip: ipDe,
    tentativas: cfg.LIMITE_TENTATIVAS,
    janelaMs: cfg.LIMITE_JANELA_S * 1000,
    erro: (texto, dados) => log.error(texto, dados),
  })
}
