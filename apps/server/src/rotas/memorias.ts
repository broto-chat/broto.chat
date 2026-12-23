import { z } from 'zod'
import type { Contexto } from '../http/contexto'
import { enumeraAceitandoAntigo } from '../http/esquemas'
import { corpo, doWs, ErroPedido } from '../http/pedido'

export function rotas({ w, db, avisa, motor, visao, exige }: Contexto) {
  w.post('/agents/:id/memory/organize', async (c) => {
    const a = doWs(db.agente(c.req.param('id')), c.get('workspace'))
    exige(c, 'agentes.editar')
    const r = await motor.curaMemoria(a.id, true)
    if (!r) throw new ErroPedido(400, "{agent}'s memory is turned off in Access.", { agent: a.nome })
    return c.json(r)
  })

  w.get('/agents/:id/memories', (c) => {
    const a = doWs(db.agente(c.req.param('id')), c.get('workspace'))
    if (!visao(c).ve(a.id)) throw new ErroPedido(404, 'Not found.')
    return c.json(db.memorias(a.id))
  })

  w.post('/agents/:id/memories', async (c) => {
    const ws = c.get('workspace')
    exige(c, 'memoria.revisar')
    const a = doWs(db.agente(c.req.param('id')), ws)
    const b = await corpo(c, z.object({ texto: z.string().trim().min(1).max(500) }))
    const m = db.criaMemoria({ workspaceId: ws.id, agenteId: a.id, texto: b.texto, origem: 'pessoa' })
    avisa(ws.id, { tipo: 'memoria', memoria: m })
    return c.json(m, 201)
  })

  w.patch('/memories/:id', async (c) => {
    exige(c, 'memoria.revisar')
    const ws = c.get('workspace')
    const m = doWs(db.memoria(c.req.param('id')), ws)
    const b = await corpo(
      c,
      z.object({
        texto: z.string().trim().min(1).max(500).optional(),
        estado: enumeraAceitandoAntigo('memories.state', ['active', 'suggested']).optional(),
      }),
    )
    const nova = db.atualizaMemoria(m.id, b)
    if (nova) avisa(ws.id, { tipo: 'memoria', memoria: nova })
    return c.json(nova)
  })

  w.delete('/memories/:id', (c) => {
    exige(c, 'memoria.revisar')
    const ws = c.get('workspace')
    const m = doWs(db.memoria(c.req.param('id')), ws)
    db.apagaMemoria(m.id)
    db.registra({
      workspaceId: ws.id,
      tipo: 'memoria.apagada',
      atorTipo: 'pessoa',
      atorId: c.get('pessoa').id,
      resumo: `Deleted a memory of ${db.agente(m.agenteId)?.nome ?? 'agente'}`,
      dados: { texto: m.texto },
    })
    avisa(ws.id, { tipo: 'memoria', memoria: m, removida: true })
    return c.json({ ok: true })
  })
}
