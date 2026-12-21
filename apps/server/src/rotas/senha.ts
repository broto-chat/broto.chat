import type { Banco } from '@broto/db'
import type { Context, Env, Hono } from 'hono'
import { z } from 'zod'
import { hashSenha } from '../auth'
import type { Enviador } from '../email'
import type { Contexto } from '../http/contexto'
import { tr } from '../http/idioma'
import { Limitador, recusaComEspera } from '../limite'
import type { PedidosDeSenha } from '../recuperaSenha'

interface OpcoesSenha<E extends Env> {
  app: Hono<E>
  db: Banco
  enviador: Enviador | null
  publico: string
  pedidos: PedidosDeSenha
  ip: (c: Context) => string
  tentativas: number
  janelaMs: number
  erro: (texto: string, dados: Record<string, unknown>) => void
}

const RESPOSTA_ESQUECI = 'Se esse e-mail tiver conta, chega um link para criar uma senha nova.'

function rotasSenha<E extends Env>(o: OpcoesSenha<E>) {
  const porIp = new Limitador(o.tentativas, o.janelaMs)
  const porEmail = new Limitador(3, o.janelaMs)
  const tokenPorIp = new Limitador(o.tentativas, o.janelaMs)

  o.app.post('/api/conta/esqueci', async (c) => {
    const b = z.object({ email: z.string().trim().max(320) }).safeParse(await c.req.json().catch(() => ({})))
    if (!b.success || !b.data.email.includes('@')) return c.json({ erro: tr(c, 'Enter your email.') }, 400)
    const ip = o.ip(c)
    const email = b.data.email.toLowerCase()
    const espera = Math.max(porIp.espera(ip), porEmail.espera(email))
    if (espera) return recusaComEspera(c, espera)
    porIp.falhou(ip)
    porEmail.falhou(email)
    const p = o.enviador ? o.db.pessoaPorEmail(email) : null
    if (p && o.enviador) {
      const token = o.pedidos.cria(p.id)
      o.enviador({
        para: p.email,
        assunto: 'Sua senha nova no broto.chat',
        texto: [
          `Alguém pediu uma senha nova para a conta ${p.email}.`,
          '',
          'Crie a senha por este link. Ele vale por 30 minutos e uma vez só:',
          `${o.publico}/redefinir-senha#t=${token}`,
          '',
          'Não foi você? Ignore este e-mail. Sua senha continua a mesma.',
        ].join('\n'),
      }).catch((e) => o.erro('esqueci a senha', { erro: (e as Error).message }))
    }
    return c.json({ ok: true, texto: RESPOSTA_ESQUECI, email: Boolean(o.enviador) }, 202)
  })

  o.app.post('/api/conta/redefinir', async (c) => {
    const b = z
      .object({
        token: z.string().min(1).max(200),
        senha: z.string().min(8, 'the password needs at least 8 characters').max(200),
      })
      .safeParse(await c.req.json().catch(() => ({})))
    if (!b.success) return c.json({ erro: b.error.issues[0]?.message ?? 'Pedido inválido.' }, 400)
    const ip = o.ip(c)
    const espera = tokenPorIp.espera(ip)
    if (espera) return recusaComEspera(c, espera)
    const pessoaId = o.pedidos.gasta(b.data.token)
    if (!pessoaId || !o.db.pessoa(pessoaId)) {
      tokenPorIp.falhou(ip)
      return c.json({ erro: tr(c, 'That link has expired or was already used. Ask for another.') }, 400)
    }
    o.db.atualizaPessoa(pessoaId, { senhaHash: await hashSenha(b.data.senha) })
    o.db.fechaOutrasSessoes(pessoaId, null)
    return c.json({ ok: true })
  })
}

export function rotas({ app, cfg, db, enviador, pedidosDeSenha, ipDe, log }: Contexto) {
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
