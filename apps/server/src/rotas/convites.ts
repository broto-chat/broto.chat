import { descreveErro } from '@broto/tipos'
import { z } from 'zod'
import type { Contexto } from '../http/contexto'
import { corpo, ErroPedido } from '../http/pedido'

export function rotas({ app, w, cfg, db, log, eu, enviador, registraMudancaDaTela, exige }: Contexto) {
  app.get('/api/convite/:token', (c) => {
    const cv = db.convitePorToken(c.req.param('token'))
    if (!cv) throw new ErroPedido(404, 'This invitation has already been used or was canceled.')
    const ws = db.workspace(cv.workspaceId)
    return c.json({ workspace: ws?.nome ?? '', email: cv.email, cargo: cv.cargo })
  })

  app.post('/api/convite/:token/aceitar', (c) => {
    const p = eu(c)
    const cv = db.aceitaConvite(c.req.param('token'), p.id)
    if (!cv) throw new ErroPedido(404, 'This invitation has already been used or was canceled.')
    db.registra({
      workspaceId: cv.workspaceId,
      tipo: 'pessoa.entrou',
      atorTipo: 'pessoa',
      atorId: p.id,
      resumo: `${p.nome} entrou no workspace`,
      dados: { conviteId: cv.id },
    })
    return c.json({ workspaceId: cv.workspaceId, workspaces: db.workspacesDe(p.id) })
  })

  w.post('/convites', async (c) => {
    exige(c, 'pessoas.convidar')
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const b = await corpo(
      c,
      z.object({ email: z.email(), cargo: z.enum(['admin', 'membro']).default('membro') }),
    )
    const ja = db.pessoaPorEmail(b.email)
    if (ja && db.cargo(ws.id, ja.id))
      throw new ErroPedido(409, '{name} is already on the team.', { name: ja.nome })
    const cv = db.criaConvite({ workspaceId: ws.id, email: b.email, cargo: b.cargo, criadoPor: p.id })
    registraMudancaDaTela(c, {
      alvoTipo: 'convite',
      alvoId: cv.id,
      alvoNome: cv.email,
      acao: 'criar',
      antes: null,
      depois: { email: cv.email, cargo: cv.cargo },
    })
    const link = `${cfg.PUBLIC_URL}/convite/${cv.token}`
    let enviado = false
    if (enviador) {
      await enviador({
        para: cv.email,
        assunto: `${p.nome} chamou você para o ${ws.nome} no broto.chat`,
        texto: `${p.nome} chamou você para o time ${ws.nome}, onde pessoas e agentes trabalham juntos.\n\nEntre por aqui:\n${link}`,
      })
        .then(() => {
          enviado = true
        })
        .catch((e) => log.error('convite', { erro: descreveErro(e) }))
    }
    db.registra({
      workspaceId: ws.id,
      tipo: 'pessoa.convidada',
      atorTipo: 'pessoa',
      atorId: p.id,
      resumo: `Convidou ${cv.email}`,
      dados: { conviteId: cv.id },
    })
    return c.json({ convite: cv, link, enviado }, 201)
  })

  w.delete('/convites/:id', (c) => {
    exige(c, 'pessoas.convidar')
    db.apagaConvite(c.get('workspace').id, c.req.param('id'))
    return c.json({ ok: true })
  })
}
