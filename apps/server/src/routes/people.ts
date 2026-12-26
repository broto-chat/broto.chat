import { mayGiveBaseRole } from '@broto/types'
import { z } from 'zod'
import type { RouteContext } from '../http/context'
import { body, RequestError } from '../http/request'
import { listAcceptingOld } from '../http/schemas'

export function peopleRoutes({
  w,
  db,
  avisa,
  enviador,
  permissoes,
  registraMudancaDaTela,
  exige,
  motor,
}: RouteContext) {
  w.get('/people', (c) => {
    const ws = c.get('workspace')
    return c.json({
      membros: db.members(ws.id),
      convites: permissoes(c).has('pessoas.convidar')
        ? db.invites(ws.id).filter((i) => mayGiveBaseRole(c.get('cargo'), i.cargo))
        : [],
      email: Boolean(enviador),
    })
  })

  w.patch('/members/:id', async (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const b = await body(
      c,
      z.object({
        cargo: listAcceptingOld('members.role', ['owner', 'admin', 'member']).optional(),
        cargos: z.array(z.string().max(60)).max(50).optional(),
        setores: z.array(z.string().max(60)).max(200).optional(),
        escopo: z.enum(['tudo', 'setores', 'proprio']).nullable().optional(),
      }),
    )
    const target = c.req.param('id')
    const current = db.role(ws.id, target)
    if (!current) throw new RequestError(404, 'That person is not on the team.')
    if (b.setores !== undefined || b.escopo !== undefined) {
      exige(c, 'pessoas.gerenciar')
      const fromHere = new Set(db.departments(ws.id).map((s) => s.id))
      if (b.setores?.some((id) => !fromHere.has(id))) throw new RequestError(404, 'Department not found.')
      const before = db.member(ws.id, target)
      const view = {
        ...(b.setores !== undefined ? { setores: b.setores } : {}),
        ...(b.escopo !== undefined ? { escopo: b.escopo } : {}),
      }
      db.changeMemberView(ws.id, target, view)
      if (before)
        registraMudancaDaTela(c, {
          alvoTipo: 'pessoa',
          alvoId: target,
          alvoNome: before.nome,
          acao: 'alterar',
          antes: Object.fromEntries(Object.keys(view).map((k) => [k, before[k as keyof typeof view]])),
          depois: view,
        })
      db.register({
        workspaceId: ws.id,
        tipo: 'pessoa.visao',
        atorTipo: 'person',
        atorId: p.id,
        resumo: `Changed what ${db.person(target)?.nome ?? 'someone'} sees`,
        dados: { pessoaId: target, antes: { setores: before?.setores, escopo: before?.escopo } },
      })
      avisa(ws.id, { tipo: 'membros' })
    }
    if (b.cargos) {
      exige(c, 'pessoas.gerenciar')
      const my = permissoes(c)
      const fromHere = db.teamRoles(ws.id)
      const before = db.member(ws.id, target)?.cargos ?? []
      for (const id of b.cargos) {
        const ct = fromHere.find((x) => x.id === id)
        if (!ct) throw new RequestError(404, 'Role not found.')
        if (!before.includes(id) && ct.permissoes.some((x) => !my.has(x)))
          throw new RequestError(403, 'The role {role} grants things you cannot grant.', { role: ct.nome })
      }
      db.changeMemberRoles(ws.id, target, b.cargos)
      registraMudancaDaTela(c, {
        alvoTipo: 'pessoa',
        alvoId: target,
        alvoNome: db.person(target)?.nome ?? '',
        acao: 'alterar',
        antes: { cargos: before },
        depois: { cargos: b.cargos },
      })
      db.register({
        workspaceId: ws.id,
        tipo: 'pessoa.cargo',
        atorTipo: 'person',
        atorId: p.id,
        resumo: `Changed the roles of ${db.person(target)?.nome ?? 'someone'}`,
        dados: { pessoaId: target, antes: before },
      })
      avisa(ws.id, { tipo: 'membros' })
    }
    if (!b.cargo || b.cargo === current) return c.json(db.members(ws.id))
    if (c.get('cargo') !== 'owner') throw new RequestError(403, "Only an owner can change people's roles.")
    if (
      current === 'owner' &&
      b.cargo !== 'owner' &&
      db.members(ws.id).filter((m) => m.cargo === 'owner').length < 2
    )
      throw new RequestError(409, 'The team needs at least one owner.')
    db.changeRole(ws.id, target, b.cargo)
    registraMudancaDaTela(c, {
      alvoTipo: 'pessoa',
      alvoId: target,
      alvoNome: db.person(target)?.nome ?? '',
      acao: 'alterar',
      antes: { cargo: current },
      depois: { cargo: b.cargo },
    })
    avisa(ws.id, { tipo: 'membros' })
    db.register({
      workspaceId: ws.id,
      tipo: 'pessoa.cargo',
      atorTipo: 'person',
      atorId: p.id,
      resumo: `Changed ${db.person(target)?.nome ?? 'someone'} to ${b.cargo}`,
      dados: { pessoaId: target, antes: current },
    })
    return c.json(db.members(ws.id))
  })

  w.delete('/members/:id', (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const target = c.req.param('id')
    if (target !== p.id) exige(c, 'pessoas.gerenciar')
    const current = db.role(ws.id, target)
    if (!current) throw new RequestError(404, 'That person is not on the team.')
    if (current === 'owner' && c.get('cargo') !== 'owner' && target !== p.id)
      throw new RequestError(403, 'Only an owner can remove another owner.')
    if (current === 'owner' && db.members(ws.id).filter((m) => m.cargo === 'owner').length < 2)
      throw new RequestError(409, 'The team needs at least one owner. Transfer ownership before leaving.')
    const left = db.member(ws.id, target)
    db.removeMember(ws.id, target)
    motor.stopDeparted()
    if (left)
      registraMudancaDaTela(c, {
        alvoTipo: 'pessoa',
        alvoId: target,
        alvoNome: left.nome,
        acao: 'apagar',
        antes: { ...left },
        depois: { removida: true },
      })
    db.register({
      workspaceId: ws.id,
      tipo: 'pessoa.saiu',
      atorTipo: 'person',
      atorId: p.id,
      resumo:
        target === p.id
          ? `${p.nome} left the team`
          : `Removed ${db.person(target)?.nome ?? 'someone'} from the team`,
      dados: { pessoaId: target },
    })
    return c.json({ ok: true })
  })
}
