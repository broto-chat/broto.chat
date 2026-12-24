import {
  aplicaItem,
  confereDesfazer,
  confereItem,
  desfaz,
  type GanchosGestao,
  permissaoParaDesfazer,
} from '@broto/engine'
import type { Notice, Proposal, Workspace } from '@broto/types'
import { Failure } from '../failure'
import type { RouteContext } from '../http/context'
import { RequestError } from '../http/request'

export function changesRoutes({
  w,
  db,
  avisa,
  ganchosGestao,
  permissoes,
  visao,
  doEscopo,
  exige,
}: RouteContext) {
  w.get('/changes', (c) => {
    const ws = c.get('workspace')
    const target = c.req.query('alvo')
    const list = db.changes(ws.id, {
      ...(target ? { alvoId: target } : {}),
      limite: Number(c.req.query('limite')) || 150,
    })
    if (permissoes(c).has('auditoria.ver')) return c.json(list)
    const v = visao(c)
    const eu = c.get('pessoa').id
    return c.json(
      list.filter(
        (m) =>
          (m.alvoTipo === 'agente' && v.ve(m.alvoId)) ||
          m.alvoTipo === 'rotina' ||
          (m.alvoTipo === 'pessoa' && m.alvoId === eu),
      ),
    )
  })

  w.post('/changes/:id/undo', (c) => {
    const ws = c.get('workspace')
    const m = db.change(c.req.param('id'))
    if (!m || m.workspaceId !== ws.id) throw new RequestError(404, 'Change not found.')
    const needs = permissaoParaDesfazer(m)
    const handles = m.alvoTipo === 'agente' && db.agent(m.alvoId)?.responsavelId === c.get('pessoa').id
    if (!permissoes(c).has(needs) && !handles) exige(c, needs)
    if (m.antes && 'autonomia' in m.antes) exige(c, 'autonomia.gerenciar')
    try {
      confereDesfazer(db, ws, m, c.get('pessoa').id)
    } catch (error) {
      throw new RequestError(403, '{reason}.', { reason: error as Error })
    }
    try {
      return c.json(desfaz(db, m.id, c.get('pessoa').id, (a) => avisa(ws.id, a), ganchosGestao))
    } catch (error) {
      throw new RequestError(409, '{reason}.', { reason: error as Error })
    }
  })

  w.get('/proposals', (c) => {
    const ws = c.get('workspace')
    const state = c.req.query('estado') as Proposal['estado'] | undefined
    return c.json(doEscopo(c, db.proposals(ws.id, state), (p) => p.agenteId))
  })

  w.post('/proposals/:id/apply', (c) => {
    const ws = c.get('workspace')
    const p = db.proposal(c.req.param('id'))
    if (!p || p.workspaceId !== ws.id) throw new RequestError(404, 'Proposal not found.')
    if (p.estado !== 'open') throw new RequestError(409, 'This proposal has already been decided.')
    const person = c.get('pessoa')
    try {
      for (const item of p.itens) confereItem(db, ws, item, person.id)
    } catch (error) {
      throw new RequestError(403, 'Cannot apply: {reason}.', { reason: error as Error })
    }
    const notices: Notice[] = []
    const after: (() => void)[] = []
    const postponed: GanchosGestao = {
      convidou: (...x) => after.push(() => ganchosGestao.convidou?.(...x)),
      conexaoMudou: (...x) => after.push(() => ganchosGestao.conexaoMudou?.(...x)),
      conexaoApagada: (...x) => after.push(() => ganchosGestao.conexaoApagada?.(...x)),
      maquinaApagada: (...x) => after.push(() => ganchosGestao.maquinaApagada?.(...x)),
    }
    try {
      db.transaction(() => {
        if (!db.decideProposal(p.id, 'applied', person.id))
          throw new Failure('this proposal has already been decided')
        for (const item of p.itens) {
          const current = db.workspace(ws.id) as Workspace
          confereItem(db, current, item, person.id)
          aplicaItem(
            db,
            current,
            item,
            { tipo: 'person', id: person.id, emNomeDe: person.id, propostaId: p.id, motivo: p.titulo },
            (a) => notices.push(a),
            postponed,
          )
        }
      })
    } catch (error) {
      throw new RequestError(409, 'Could not apply: {reason}.', { reason: error as Error })
    }
    for (const f of after) f()
    for (const a of notices) avisa(ws.id, a)
    const x = db.proposal(p.id) as Proposal
    avisa(ws.id, { tipo: 'proposta', proposta: x })
    return c.json(x)
  })

  w.post('/proposals/:id/reject', (c) => {
    const ws = c.get('workspace')
    const p = db.proposal(c.req.param('id'))
    if (!p || p.workspaceId !== ws.id) throw new RequestError(404, 'Proposal not found.')
    if (!db.decideProposal(p.id, 'declined', c.get('pessoa').id))
      throw new RequestError(409, 'This proposal has already been decided.')
    db.register({
      workspaceId: ws.id,
      tipo: 'gestao.proposta_recusada',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Declined the proposal: ${p.titulo}`,
      dados: { propostaId: p.id },
    })
    const x = db.proposal(p.id) as Proposal
    avisa(ws.id, { tipo: 'proposta', proposta: x })
    return c.json(x)
  })
}
