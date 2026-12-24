import type { Agent, Id, Integration } from '@broto/types'
import type { Context } from 'hono'
import { z } from 'zod'
import { hashDoToken } from '../auth'
import type { RouteContext } from '../http/context'
import { body, RequestError } from '../http/request'
import { Limitador, recusaComEspera } from '../limite'

export function v1Routes({ app, db, avisa, motor, ipDe, porTokenIp }: RouteContext) {
  const byIntegration = new Limitador(60, 60_000)
  const integrationOf = (c: Context) => {
    const cab = c.req.header('authorization') ?? ''
    const token = /^Bearer\s+(brti_[\w-]{20,80})$/.exec(cab.trim())?.[1]
    const i = token ? db.tokenIntegration(hashDoToken(token)) : null
    if (!i) {
      porTokenIp.falhou(ipDe(c))
      throw new RequestError(401, 'Invalid or revoked integration token.')
    }
    return i
  }
  const channelsOf = (i: Integration) =>
    db.channels(i.workspaceId).filter((x) => i.canais.includes(x.id) && !x.arquivada)

  app.get('/api/v1/channels', (c) => {
    const i = integrationOf(c)
    return c.json(channelsOf(i).map((x) => ({ id: x.id, nome: x.nome })))
  })

  app.post('/api/v1/messages', async (c) => {
    const i = integrationOf(c)
    const wait = byIntegration.espera(i.id)
    if (wait) return recusaComEspera(c, wait)
    byIntegration.falhou(i.id)
    const b = await body(
      c,
      z.object({
        canal: z.string().trim().min(1).max(120),
        texto: z.string().trim().min(1).max(8000),
        threadId: z.string().max(80).optional(),
      }),
    )
    const target = b.canal.replace(/^#/, '').toLowerCase()
    const channel = channelsOf(i).find((x) => x.id === b.canal || x.nome.toLowerCase() === target)
    if (!channel) throw new RequestError(403, 'This integration does not write to that channel.')
    if (b.threadId) {
      const root = db.message(b.threadId)
      if (!root || root.conversaId !== channel.id)
        throw new RequestError(400, 'That conversation does not belong to this channel.')
    }
    const m = db.createMessage({
      conversaId: channel.id,
      threadId: b.threadId ?? null,
      autorTipo: 'integration',
      autorId: i.id,
      texto: b.texto,
    })
    db.usedIntegration(i.id)
    avisa(i.workspaceId, { tipo: 'mensagem', conversaId: channel.id, mensagem: m })
    const targets = new Map<Id, Agent>()
    for (const [, n] of b.texto.matchAll(/@([\p{L}\d_-]+)/gu)) {
      const a = n ? db.agentByName(i.workspaceId, n) : null
      if (a && !a.arquivado) {
        targets.set(a.id, a)
        db.addParticipant(channel.id, { tipo: 'agent', id: a.id })
      }
    }
    for (const [id, mode] of Object.entries(channel.respostas ?? {})) {
      if (mode === 'nunca') targets.delete(id)
      else if (mode === 'sempre' && !targets.has(id)) {
        const a = db.agent(id)
        if (a && !a.arquivado && a.workspaceId === i.workspaceId) targets.set(a.id, a)
      }
    }
    for (const a of targets.values())
      motor.receive({
        workspaceId: i.workspaceId,
        agenteId: a.id,
        tipo: 'message',
        chave: `integracao:${m.id}:${a.id}`,
        conversaId: channel.id,
        ...(b.threadId ? { threadId: b.threadId } : {}),
        texto: `${i.nome} (outside app, not a person) wrote in #${channel.nome}: ${b.texto}`,
        titulo: b.texto.slice(0, 80),
      })
    db.register({
      workspaceId: i.workspaceId,
      tipo: 'integracao.mensagem',
      atorTipo: 'system',
      atorId: null,
      resumo: `${i.nome} wrote in #${channel.nome}`,
      dados: { integracaoId: i.id, mensagemId: m.id, agentes: [...targets.keys()] },
    })
    return c.json({ id: m.id, canal: { id: channel.id, nome: channel.nome } }, 201)
  })
}
