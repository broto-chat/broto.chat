import { describeError, type Invite, mayGiveBaseRole } from '@broto/types'
import { z } from 'zod'
import type { RouteContext } from '../http/context'
import { tr } from '../http/language'
import { body, RequestError } from '../http/request'
import { listAcceptingOld } from '../http/schemas'

export function requireInvitedEmail(invite: Invite, email: string) {
  if (invite.email.toLowerCase() !== email.trim().toLowerCase())
    throw new RequestError(403, 'This invitation is for another email. Sign in with the invited email.')
}

export function invitesRoutes({
  app,
  w,
  cfg,
  db,
  log,
  eu,
  enviador,
  registraMudancaDaTela,
  exige,
}: RouteContext) {
  app.get('/api/invite/:token', (c) => {
    const cv = db.inviteByToken(c.req.param('token'))
    if (!cv) throw new RequestError(404, 'This invitation has already been used or was canceled.')
    const ws = db.workspace(cv.workspaceId)
    return c.json({ workspace: ws?.nome ?? '', email: cv.email, cargo: cv.cargo })
  })

  app.post('/api/invite/:token/accept', (c) => {
    const p = eu(c)
    const open = db.inviteByToken(c.req.param('token'))
    if (open) requireInvitedEmail(open, p.email)
    const cv = db.acceptInvite(c.req.param('token'), p.id)
    if (!cv) throw new RequestError(404, 'This invitation has already been used or was canceled.')
    db.register({
      workspaceId: cv.workspaceId,
      tipo: 'pessoa.entrou',
      atorTipo: 'person',
      atorId: p.id,
      resumo: `${p.nome} joined the workspace`,
      dados: { conviteId: cv.id },
    })
    return c.json({ workspaceId: cv.workspaceId, workspaces: db.workspacesOf(p.id) })
  })

  w.post('/invites', async (c) => {
    exige(c, 'pessoas.convidar')
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const b = await body(
      c,
      z.object({
        email: z.email(),
        cargo: listAcceptingOld('invites.role', ['admin', 'member']).default('member'),
      }),
    )
    if (!mayGiveBaseRole(c.get('cargo'), b.cargo))
      throw new RequestError(403, 'Only an owner or an admin can invite an admin.')
    const already = db.personByEmail(b.email)
    if (already && db.role(ws.id, already.id))
      throw new RequestError(409, '{name} is already on the team.', { name: already.nome })
    const cv = db.createInvite({ workspaceId: ws.id, email: b.email, cargo: b.cargo, criadoPor: p.id })
    registraMudancaDaTela(c, {
      alvoTipo: 'convite',
      alvoId: cv.id,
      alvoNome: cv.email,
      acao: 'criar',
      antes: null,
      depois: { email: cv.email, cargo: cv.cargo },
    })
    const link = `${cfg.PUBLIC_URL}/convite/${cv.token}`
    let sent = false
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
          sent = true
        })
        .catch((e) => log.error('convite', { erro: describeError(e) }))
    }
    db.register({
      workspaceId: ws.id,
      tipo: 'pessoa.convidada',
      atorTipo: 'person',
      atorId: p.id,
      resumo: `Invited ${cv.email}`,
      dados: { conviteId: cv.id },
    })
    return c.json({ convite: cv, link, enviado: sent }, 201)
  })

  w.delete('/invites/:id', (c) => {
    exige(c, 'pessoas.convidar')
    db.deleteInvite(c.get('workspace').id, c.req.param('id'))
    return c.json({ ok: true })
  })
}
