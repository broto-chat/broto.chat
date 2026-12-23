import { z } from 'zod'
import type { Contexto } from '../http/contexto'
import { enumeraAceitandoAntigo } from '../http/esquemas'
import { corpo, ErroPedido } from '../http/pedido'

export function rotas({ w, db, avisa, enviador, permissoes, registraMudancaDaTela, exige }: Contexto) {
  w.get('/people', (c) => {
    const ws = c.get('workspace')
    return c.json({
      membros: db.membros(ws.id),
      convites: permissoes(c).has('pessoas.convidar') ? db.convites(ws.id) : [],
      email: Boolean(enviador),
    })
  })

  w.patch('/members/:id', async (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const b = await corpo(
      c,
      z.object({
        cargo: enumeraAceitandoAntigo('members.role', ['owner', 'admin', 'member']).optional(),
        cargos: z.array(z.string().max(60)).max(50).optional(),
        setores: z.array(z.string().max(60)).max(200).optional(),
        escopo: z.enum(['tudo', 'setores', 'proprio']).nullable().optional(),
      }),
    )
    const alvo = c.req.param('id')
    const atual = db.cargo(ws.id, alvo)
    if (!atual) throw new ErroPedido(404, 'That person is not on the team.')
    if (b.setores !== undefined || b.escopo !== undefined) {
      exige(c, 'pessoas.gerenciar')
      const daqui = new Set(db.setores(ws.id).map((s) => s.id))
      if (b.setores?.some((id) => !daqui.has(id))) throw new ErroPedido(404, 'Department not found.')
      const antes = db.membro(ws.id, alvo)
      const visao = {
        ...(b.setores !== undefined ? { setores: b.setores } : {}),
        ...(b.escopo !== undefined ? { escopo: b.escopo } : {}),
      }
      db.mudaVisaoDoMembro(ws.id, alvo, visao)
      if (antes)
        registraMudancaDaTela(c, {
          alvoTipo: 'pessoa',
          alvoId: alvo,
          alvoNome: antes.nome,
          acao: 'alterar',
          antes: Object.fromEntries(Object.keys(visao).map((k) => [k, antes[k as keyof typeof visao]])),
          depois: visao,
        })
      db.registra({
        workspaceId: ws.id,
        tipo: 'pessoa.visao',
        atorTipo: 'person',
        atorId: p.id,
        resumo: `Changed what ${db.pessoa(alvo)?.nome ?? 'someone'} sees`,
        dados: { pessoaId: alvo, antes: { setores: antes?.setores, escopo: antes?.escopo } },
      })
      avisa(ws.id, { tipo: 'membros' })
    }
    if (b.cargos) {
      exige(c, 'pessoas.gerenciar')
      const meus = permissoes(c)
      const daqui = db.cargosTime(ws.id)
      const antes = db.membro(ws.id, alvo)?.cargos ?? []
      for (const id of b.cargos) {
        const ct = daqui.find((x) => x.id === id)
        if (!ct) throw new ErroPedido(404, 'Role not found.')
        if (!antes.includes(id) && ct.permissoes.some((x) => !meus.has(x)))
          throw new ErroPedido(403, 'The role {role} grants things you cannot grant.', { role: ct.nome })
      }
      db.mudaCargosDoMembro(ws.id, alvo, b.cargos)
      registraMudancaDaTela(c, {
        alvoTipo: 'pessoa',
        alvoId: alvo,
        alvoNome: db.pessoa(alvo)?.nome ?? '',
        acao: 'alterar',
        antes: { cargos: antes },
        depois: { cargos: b.cargos },
      })
      db.registra({
        workspaceId: ws.id,
        tipo: 'pessoa.cargo',
        atorTipo: 'person',
        atorId: p.id,
        resumo: `Changed the roles of ${db.pessoa(alvo)?.nome ?? 'someone'}`,
        dados: { pessoaId: alvo, antes },
      })
      avisa(ws.id, { tipo: 'membros' })
    }
    if (!b.cargo || b.cargo === atual) return c.json(db.membros(ws.id))
    if (c.get('cargo') !== 'owner') throw new ErroPedido(403, "Only an owner can change people's roles.")
    if (
      atual === 'owner' &&
      b.cargo !== 'owner' &&
      db.membros(ws.id).filter((m) => m.cargo === 'owner').length < 2
    )
      throw new ErroPedido(409, 'The team needs at least one owner.')
    db.mudaCargo(ws.id, alvo, b.cargo)
    registraMudancaDaTela(c, {
      alvoTipo: 'pessoa',
      alvoId: alvo,
      alvoNome: db.pessoa(alvo)?.nome ?? '',
      acao: 'alterar',
      antes: { cargo: atual },
      depois: { cargo: b.cargo },
    })
    avisa(ws.id, { tipo: 'membros' })
    db.registra({
      workspaceId: ws.id,
      tipo: 'pessoa.cargo',
      atorTipo: 'person',
      atorId: p.id,
      resumo: `Changed ${db.pessoa(alvo)?.nome ?? 'someone'} to ${b.cargo}`,
      dados: { pessoaId: alvo, antes: atual },
    })
    return c.json(db.membros(ws.id))
  })

  w.delete('/members/:id', (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const alvo = c.req.param('id')
    if (alvo !== p.id) exige(c, 'pessoas.gerenciar')
    const atual = db.cargo(ws.id, alvo)
    if (!atual) throw new ErroPedido(404, 'That person is not on the team.')
    if (atual === 'owner' && c.get('cargo') !== 'owner' && alvo !== p.id)
      throw new ErroPedido(403, 'Only an owner can remove another owner.')
    if (atual === 'owner' && db.membros(ws.id).filter((m) => m.cargo === 'owner').length < 2)
      throw new ErroPedido(409, 'The team needs at least one owner. Transfer ownership before leaving.')
    const saiu = db.membro(ws.id, alvo)
    db.removeMembro(ws.id, alvo)
    if (saiu)
      registraMudancaDaTela(c, {
        alvoTipo: 'pessoa',
        alvoId: alvo,
        alvoNome: saiu.nome,
        acao: 'apagar',
        antes: { ...saiu },
        depois: { removida: true },
      })
    db.registra({
      workspaceId: ws.id,
      tipo: 'pessoa.saiu',
      atorTipo: 'person',
      atorId: p.id,
      resumo:
        alvo === p.id
          ? `${p.nome} left the team`
          : `Removed ${db.pessoa(alvo)?.nome ?? 'someone'} from the team`,
      dados: { pessoaId: alvo },
    })
    return c.json({ ok: true })
  })
}
