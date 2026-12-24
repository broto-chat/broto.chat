import type { Id } from '@broto/types'
import { z } from 'zod'
import { hashDoToken } from '../auth'
import type { RouteContext } from '../http/context'
import { body, ofWs, RequestError } from '../http/request'

export function integrationsRoutes({ w, cfg, db, avisa, exige }: RouteContext) {
  w.get('/integrations', (c) => {
    exige(c, 'apps.conectar')
    return c.json(db.integrations(c.get('workspace').id))
  })

  const integrationSchema = z.object({
    nome: z.string().trim().min(1).max(60),
    descricao: z.string().trim().max(300).default(''),
    canais: z.array(z.string().max(80)).max(50).default([]),
  })
  const validChannels = (ws: Id, ids: string[]) => {
    const my = new Set(db.channels(ws).map((x) => x.id))
    if (ids.some((x) => !my.has(x)))
      throw new RequestError(400, 'One of the channels does not belong to this workspace.')
    return [...new Set(ids)]
  }

  w.post('/integrations', async (c) => {
    exige(c, 'apps.conectar')
    const ws = c.get('workspace')
    const b = await body(c, integrationSchema)
    if (db.integrations(ws.id).length >= 50)
      throw new RequestError(409, 'You reached the limit of 50 integrations.')
    const token = `brti_${Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString('base64url')}`
    const i = db.createIntegration(
      {
        workspaceId: ws.id,
        nome: b.nome,
        descricao: b.descricao,
        canais: validChannels(ws.id, b.canais),
        prefixo: token.slice(0, 9),
        criadoPor: c.get('pessoa').id,
      },
      hashDoToken(token),
    )
    db.register({
      workspaceId: ws.id,
      tipo: 'integracao.criada',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Connected the app ${i.nome}`,
      dados: { integracaoId: i.id, canais: i.canais },
    })
    avisa(ws.id, { tipo: 'integracoes', workspaceId: ws.id })
    return c.json({ integracao: i, token, endereco: `${cfg.PUBLIC_URL.replace(/\/$/, '')}/api/v1` }, 201)
  })

  w.patch('/integrations/:id', async (c) => {
    exige(c, 'apps.conectar')
    const ws = c.get('workspace')
    const i = ofWs(db.integration(c.req.param('id')), ws)
    if (i.revogadaEm) throw new RequestError(404, 'Not found.')
    const b = await body(c, integrationSchema.partial())
    const fresh = db.updateIntegration(i.id, {
      ...(b.nome ? { nome: b.nome } : {}),
      ...(b.descricao !== undefined ? { descricao: b.descricao } : {}),
      ...(b.canais ? { canais: validChannels(ws.id, b.canais) } : {}),
    })
    avisa(ws.id, { tipo: 'integracoes', workspaceId: ws.id })
    return c.json(fresh)
  })

  w.delete('/integrations/:id', (c) => {
    exige(c, 'apps.conectar')
    const ws = c.get('workspace')
    const i = ofWs(db.integration(c.req.param('id')), ws)
    db.revokeIntegration(i.id)
    db.register({
      workspaceId: ws.id,
      tipo: 'integracao.revogada',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Disconnected the app ${i.nome}`,
      dados: { integracaoId: i.id },
    })
    avisa(ws.id, { tipo: 'integracoes', workspaceId: ws.id })
    return c.json({ ok: true })
  })
}
