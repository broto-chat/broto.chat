import { describeError } from '@broto/tipos'
import { z } from 'zod'
import type { Contexto } from '../http/contexto'
import { enumeraAceitandoAntigo } from '../http/esquemas'
import { tr } from '../http/idioma'
import { corpo, ErroPedido } from '../http/pedido'

export function rotas({ app, w, cfg, db, log, eu, enviador, registraMudancaDaTela, exige }: Contexto) {
  app.get('/api/invite/:token', (c) => {
    const cv = db.convitePorToken(c.req.param('token'))
    if (!cv) throw new ErroPedido(404, 'This invitation has already been used or was canceled.')
    const ws = db.workspace(cv.workspaceId)
    return c.json({ workspace: ws?.nome ?? '', email: cv.email, cargo: cv.cargo })
  })

  app.post('/api/invite/:token/accept', (c) => {
    const p = eu(c)
    const cv = db.aceitaConvite(c.req.param('token'), p.id)
    if (!cv) throw new ErroPedido(404, 'This invitation has already been used or was canceled.')
    db.registra({
      workspaceId: cv.workspaceId,
      tipo: 'pessoa.entrou',
      atorTipo: 'person',
      atorId: p.id,
      resumo: `${p.nome} joined the workspace`,
      dados: { conviteId: cv.id },
    })
    return c.json({ workspaceId: cv.workspaceId, workspaces: db.workspacesDe(p.id) })
  })

  w.post('/invites', async (c) => {
    exige(c, 'pessoas.convidar')
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const b = await corpo(
      c,
      z.object({
        email: z.email(),
        cargo: enumeraAceitandoAntigo('invites.role', ['admin', 'member']).default('member'),
      }),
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
        assunto: tr(c, '{inviter} invited you to {workspace} on broto.chat', {
          inviter: p.nome,
          workspace: ws.nome,
        }),
        texto: tr(
          c,
          '{inviter} invited you to the team {workspace}, where people and agents work together.\n\nJoin here:\n{link}',
          { inviter: p.nome, workspace: ws.nome, link },
        ),
      })
        .then(() => {
          enviado = true
        })
        .catch((e) => log.error('convite', { erro: describeError(e) }))
    }
    db.registra({
      workspaceId: ws.id,
      tipo: 'pessoa.convidada',
      atorTipo: 'person',
      atorId: p.id,
      resumo: `Invited ${cv.email}`,
      dados: { conviteId: cv.id },
    })
    return c.json({ convite: cv, link, enviado }, 201)
  })

  w.delete('/invites/:id', (c) => {
    exige(c, 'pessoas.convidar')
    db.apagaConvite(c.get('workspace').id, c.req.param('id'))
    return c.json({ ok: true })
  })
}
