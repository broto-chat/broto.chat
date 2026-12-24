import { z } from 'zod'
import type { RouteContext } from '../http/context'
import { body, RequestError } from '../http/request'
import { listAcceptingOld } from '../http/schemas'

export function rotas({ w, db, avisa, enviador, permissoes, registraMudancaDaTela, exige }: RouteContext) {
  w.get('/people', (c) => {
    const ws = c.get('workspace')
    return c.json({
      membros: db.members(ws.id),
      convites: permissoes(c).has('pessoas.convidar') ? db.invites(ws.id) : [],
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
    const alvo = c.req.param('id')
    const atual = db.role(ws.id, alvo)
    if (!atual) throw new RequestError(404, 'That person is not on the team.')
    if (b.setores !== undefined || b.escopo !== undefined) {
      exige(c, 'pessoas.gerenciar')
      const daqui = new Set(db.departments(ws.id).map((s) => s.id))
      if (b.setores?.some((id) => !daqui.has(id))) throw new RequestError(404, 'Department not found.')
      const antes = db.member(ws.id, alvo)
      const visao = {
        ...(b.setores !== undefined ? { setores: b.setores } : {}),
        ...(b.escopo !== undefined ? { escopo: b.escopo } : {}),
      }
      db.changeMemberView(ws.id, alvo, visao)
      if (antes)
        registraMudancaDaTela(c, {
          alvoTipo: 'pessoa',
          alvoId: alvo,
          alvoNome: antes.nome,
          acao: 'alterar',
          antes: Object.fromEntries(Object.keys(visao).map((k) => [k, antes[k as keyof typeof visao]])),
          depois: visao,
        })
      db.register({
        workspaceId: ws.id,
        tipo: 'pessoa.visao',
        atorTipo: 'person',
        atorId: p.id,
        resumo: `Changed what ${db.person(alvo)?.nome ?? 'someone'} sees`,
        dados: { pessoaId: alvo, antes: { setores: antes?.setores, escopo: antes?.escopo } },
      })
      avisa(ws.id, { tipo: 'membros' })
    }
    if (b.cargos) {
      exige(c, 'pessoas.gerenciar')
      const meus = permissoes(c)
      const daqui = db.teamRoles(ws.id)
      const antes = db.member(ws.id, alvo)?.cargos ?? []
      for (const id of b.cargos) {
        const ct = daqui.find((x) => x.id === id)
        if (!ct) throw new RequestError(404, 'Role not found.')
        if (!antes.includes(id) && ct.permissoes.some((x) => !meus.has(x)))
          throw new RequestError(403, 'The role {role} grants things you cannot grant.', { role: ct.nome })
      }
      db.changeMemberRoles(ws.id, alvo, b.cargos)
      registraMudancaDaTela(c, {
        alvoTipo: 'pessoa',
        alvoId: alvo,
        alvoNome: db.person(alvo)?.nome ?? '',
        acao: 'alterar',
        antes: { cargos: antes },
        depois: { cargos: b.cargos },
      })
      db.register({
        workspaceId: ws.id,
        tipo: 'pessoa.cargo',
        atorTipo: 'person',
        atorId: p.id,
        resumo: `Changed the roles of ${db.person(alvo)?.nome ?? 'someone'}`,
        dados: { pessoaId: alvo, antes },
      })
      avisa(ws.id, { tipo: 'membros' })
    }
    if (!b.cargo || b.cargo === atual) return c.json(db.members(ws.id))
    if (c.get('cargo') !== 'owner') throw new RequestError(403, "Only an owner can change people's roles.")
    if (
      atual === 'owner' &&
      b.cargo !== 'owner' &&
      db.members(ws.id).filter((m) => m.cargo === 'owner').length < 2
    )
      throw new RequestError(409, 'The team needs at least one owner.')
    db.changeRole(ws.id, alvo, b.cargo)
    registraMudancaDaTela(c, {
      alvoTipo: 'pessoa',
      alvoId: alvo,
      alvoNome: db.person(alvo)?.nome ?? '',
      acao: 'alterar',
      antes: { cargo: atual },
      depois: { cargo: b.cargo },
    })
    avisa(ws.id, { tipo: 'membros' })
    db.register({
      workspaceId: ws.id,
      tipo: 'pessoa.cargo',
      atorTipo: 'person',
      atorId: p.id,
      resumo: `Changed ${db.person(alvo)?.nome ?? 'someone'} to ${b.cargo}`,
      dados: { pessoaId: alvo, antes: atual },
    })
    return c.json(db.members(ws.id))
  })

  w.delete('/members/:id', (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const alvo = c.req.param('id')
    if (alvo !== p.id) exige(c, 'pessoas.gerenciar')
    const atual = db.role(ws.id, alvo)
    if (!atual) throw new RequestError(404, 'That person is not on the team.')
    if (atual === 'owner' && c.get('cargo') !== 'owner' && alvo !== p.id)
      throw new RequestError(403, 'Only an owner can remove another owner.')
    if (atual === 'owner' && db.members(ws.id).filter((m) => m.cargo === 'owner').length < 2)
      throw new RequestError(409, 'The team needs at least one owner. Transfer ownership before leaving.')
    const saiu = db.member(ws.id, alvo)
    db.removeMember(ws.id, alvo)
    if (saiu)
      registraMudancaDaTela(c, {
        alvoTipo: 'pessoa',
        alvoId: alvo,
        alvoNome: saiu.nome,
        acao: 'apagar',
        antes: { ...saiu },
        depois: { removida: true },
      })
    db.register({
      workspaceId: ws.id,
      tipo: 'pessoa.saiu',
      atorTipo: 'person',
      atorId: p.id,
      resumo:
        alvo === p.id
          ? `${p.nome} left the team`
          : `Removed ${db.person(alvo)?.nome ?? 'someone'} from the team`,
      dados: { pessoaId: alvo },
    })
    return c.json({ ok: true })
  })
}
