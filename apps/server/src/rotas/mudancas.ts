import {
  aplicaItem,
  confereDesfazer,
  confereItem,
  desfaz,
  type GanchosGestao,
  permissaoParaDesfazer,
} from '@broto/motor'
import type { Aviso, Proposta, Workspace } from '@broto/tipos'
import { Falha } from '../falha'
import type { Contexto } from '../http/contexto'
import { ErroPedido } from '../http/pedido'

export function rotas({ w, db, avisa, ganchosGestao, permissoes, visao, doEscopo, exige }: Contexto) {
  w.get('/mudancas', (c) => {
    const ws = c.get('workspace')
    const alvo = c.req.query('alvo')
    const lista = db.mudancas(ws.id, {
      ...(alvo ? { alvoId: alvo } : {}),
      limite: Number(c.req.query('limite')) || 150,
    })
    if (permissoes(c).has('auditoria.ver')) return c.json(lista)
    const v = visao(c)
    const eu = c.get('pessoa').id
    return c.json(
      lista.filter(
        (m) =>
          (m.alvoTipo === 'agente' && v.ve(m.alvoId)) ||
          m.alvoTipo === 'rotina' ||
          (m.alvoTipo === 'pessoa' && m.alvoId === eu),
      ),
    )
  })

  w.post('/mudancas/:id/desfazer', (c) => {
    const ws = c.get('workspace')
    const m = db.mudanca(c.req.param('id'))
    if (!m || m.workspaceId !== ws.id) throw new ErroPedido(404, 'Change not found.')
    const precisa = permissaoParaDesfazer(m)
    const cuida = m.alvoTipo === 'agente' && db.agente(m.alvoId)?.responsavelId === c.get('pessoa').id
    if (!permissoes(c).has(precisa) && !cuida) exige(c, precisa)
    if (m.antes && 'autonomia' in m.antes) exige(c, 'autonomia.gerenciar')
    try {
      confereDesfazer(db, ws, m, c.get('pessoa').id)
    } catch (erro) {
      throw new ErroPedido(403, '{reason}.', { reason: erro as Error })
    }
    try {
      return c.json(desfaz(db, m.id, c.get('pessoa').id, (a) => avisa(ws.id, a), ganchosGestao))
    } catch (erro) {
      throw new ErroPedido(409, '{reason}.', { reason: erro as Error })
    }
  })

  w.get('/propostas', (c) => {
    const ws = c.get('workspace')
    const estado = c.req.query('estado') as Proposta['estado'] | undefined
    return c.json(doEscopo(c, db.propostas(ws.id, estado), (p) => p.agenteId))
  })

  w.post('/propostas/:id/aplicar', (c) => {
    const ws = c.get('workspace')
    const p = db.proposta(c.req.param('id'))
    if (!p || p.workspaceId !== ws.id) throw new ErroPedido(404, 'Proposal not found.')
    if (p.estado !== 'aberta') throw new ErroPedido(409, 'This proposal has already been decided.')
    const pessoa = c.get('pessoa')
    try {
      for (const item of p.itens) confereItem(db, ws, item, pessoa.id)
    } catch (erro) {
      throw new ErroPedido(403, 'Cannot apply: {reason}.', { reason: erro as Error })
    }
    const avisos: Aviso[] = []
    const depois: (() => void)[] = []
    const adiados: GanchosGestao = {
      convidou: (...x) => depois.push(() => ganchosGestao.convidou?.(...x)),
      conexaoMudou: (...x) => depois.push(() => ganchosGestao.conexaoMudou?.(...x)),
      conexaoApagada: (...x) => depois.push(() => ganchosGestao.conexaoApagada?.(...x)),
      maquinaApagada: (...x) => depois.push(() => ganchosGestao.maquinaApagada?.(...x)),
    }
    try {
      db.transacao(() => {
        if (!db.decideProposta(p.id, 'aplicada', pessoa.id))
          throw new Falha('this proposal has already been decided')
        for (const item of p.itens) {
          const atual = db.workspace(ws.id) as Workspace
          confereItem(db, atual, item, pessoa.id)
          aplicaItem(
            db,
            atual,
            item,
            { tipo: 'pessoa', id: pessoa.id, emNomeDe: pessoa.id, propostaId: p.id, motivo: p.titulo },
            (a) => avisos.push(a),
            adiados,
          )
        }
      })
    } catch (erro) {
      throw new ErroPedido(409, 'Could not apply: {reason}.', { reason: erro as Error })
    }
    for (const f of depois) f()
    for (const a of avisos) avisa(ws.id, a)
    const x = db.proposta(p.id) as Proposta
    avisa(ws.id, { tipo: 'proposta', proposta: x })
    return c.json(x)
  })

  w.post('/propostas/:id/recusar', (c) => {
    const ws = c.get('workspace')
    const p = db.proposta(c.req.param('id'))
    if (!p || p.workspaceId !== ws.id) throw new ErroPedido(404, 'Proposal not found.')
    if (!db.decideProposta(p.id, 'recusada', c.get('pessoa').id))
      throw new ErroPedido(409, 'This proposal has already been decided.')
    db.registra({
      workspaceId: ws.id,
      tipo: 'gestao.proposta_recusada',
      atorTipo: 'pessoa',
      atorId: c.get('pessoa').id,
      resumo: `Declined the proposal: ${p.titulo}`,
      dados: { propostaId: p.id },
    })
    const x = db.proposta(p.id) as Proposta
    avisa(ws.id, { tipo: 'proposta', proposta: x })
    return c.json(x)
  })
}
