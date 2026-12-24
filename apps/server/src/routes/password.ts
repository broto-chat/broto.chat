import type { Db } from '@broto/db'
import type { Context, Env, Hono } from 'hono'
import { z } from 'zod'
import { hashPassword } from '../auth'
import type { Sender } from '../email'
import type { Fields } from '../failure'
import type { RouteContext } from '../http/context'
import { personLanguage, tr, translateInLanguage } from '../http/language'
import { Limitador, rejectWithWait } from '../limit'
import type { PasswordRequests } from '../recoverPassword'

interface PasswordOptions<E extends Env> {
  app: Hono<E>
  db: Db
  enviador: Sender | null
  publico: string
  pedidos: PasswordRequests
  ip: (c: Context) => string
  tentativas: number
  janelaMs: number
  erro: (text: string, data: Record<string, unknown>) => void
}

const FORGOT_RESPONSE = 'If that email has an account, a link to create a new password is on its way.'

function addPasswordRoutes<E extends Env>(o: PasswordOptions<E>) {
  const byIp = new Limitador(o.tentativas, o.janelaMs)
  const byEmail = new Limitador(3, o.janelaMs)
  const tokenByIp = new Limitador(o.tentativas, o.janelaMs)

  o.app.post('/api/account/forgot', async (c) => {
    const b = z.object({ email: z.string().trim().max(320) }).safeParse(await c.req.json().catch(() => ({})))
    if (!b.success || !b.data.email.includes('@')) return c.json({ erro: tr(c, 'Enter your email.') }, 400)
    const ip = o.ip(c)
    const email = b.data.email.toLowerCase()
    const wait = Math.max(byIp.wait(ip), byEmail.wait(email))
    if (wait) return rejectWithWait(c, wait)
    byIp.failed(ip)
    byEmail.failed(email)
    const p = o.enviador ? o.db.personByEmail(email) : null
    if (p && o.enviador) {
      const token = o.pedidos.create(p.id)
      const t = (text: string, fields?: Fields) => translateInLanguage(personLanguage(p), text, fields)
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
    return c.json({ ok: true, texto: tr(c, FORGOT_RESPONSE), email: Boolean(o.enviador) }, 202)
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
    const wait = tokenByIp.wait(ip)
    if (wait) return rejectWithWait(c, wait)
    const personId = o.pedidos.spend(b.data.token)
    if (!personId || !o.db.person(personId)) {
      tokenByIp.failed(ip)
      return c.json({ erro: tr(c, 'That link has expired or was already used. Ask for another.') }, 400)
    }
    o.db.updatePerson(personId, { senhaHash: await hashPassword(b.data.senha) })
    o.db.closeOtherSessions(personId, null)
    return c.json({ ok: true })
  })
}

export function passwordRoutes({ app, cfg, db, enviador, pedidosDeSenha, ipDe, log }: RouteContext) {
  addPasswordRoutes({
    app,
    db,
    enviador,
    publico: cfg.PUBLIC_URL,
    pedidos: pedidosDeSenha,
    ip: ipDe,
    tentativas: cfg.LIMITE_TENTATIVAS,
    janelaMs: cfg.LIMITE_JANELA_S * 1000,
    erro: (text, data) => log.error(text, data),
  })
}
