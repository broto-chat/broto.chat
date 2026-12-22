import type { Id } from '@broto/tipos'
import { z } from 'zod'
import { hashDoToken } from '../auth'
import type { Contexto } from '../http/contexto'
import { corpo, doWs, ErroPedido } from '../http/pedido'

export function rotas({ w, cfg, db, avisa, exige }: Contexto) {
  w.get('/integrations', (c) => {
    exige(c, 'apps.conectar')
    return c.json(db.integracoes(c.get('workspace').id))
  })

  const esquemaIntegracao = z.object({
    nome: z.string().trim().min(1).max(60),
    descricao: z.string().trim().max(300).default(''),
    canais: z.array(z.string().max(80)).max(50).default([]),
  })
  const canaisValidos = (ws: Id, ids: string[]) => {
    const meus = new Set(db.canais(ws).map((x) => x.id))
    if (ids.some((x) => !meus.has(x)))
      throw new ErroPedido(400, 'One of the channels does not belong to this workspace.')
    return [...new Set(ids)]
  }

  w.post('/integrations', async (c) => {
    exige(c, 'apps.conectar')
    const ws = c.get('workspace')
    const b = await corpo(c, esquemaIntegracao)
    if (db.integracoes(ws.id).length >= 50)
      throw new ErroPedido(409, 'You reached the limit of 50 integrations.')
    const token = `brti_${Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString('base64url')}`
    const i = db.criaIntegracao(
      {
        workspaceId: ws.id,
        nome: b.nome,
        descricao: b.descricao,
        canais: canaisValidos(ws.id, b.canais),
        prefixo: token.slice(0, 9),
        criadoPor: c.get('pessoa').id,
      },
      hashDoToken(token),
    )
    db.registra({
      workspaceId: ws.id,
      tipo: 'integracao.criada',
      atorTipo: 'pessoa',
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
    const i = doWs(db.integracao(c.req.param('id')), ws)
    if (i.revogadaEm) throw new ErroPedido(404, 'Not found.')
    const b = await corpo(c, esquemaIntegracao.partial())
    const nova = db.atualizaIntegracao(i.id, {
      ...(b.nome ? { nome: b.nome } : {}),
      ...(b.descricao !== undefined ? { descricao: b.descricao } : {}),
      ...(b.canais ? { canais: canaisValidos(ws.id, b.canais) } : {}),
    })
    avisa(ws.id, { tipo: 'integracoes', workspaceId: ws.id })
    return c.json(nova)
  })

  w.delete('/integrations/:id', (c) => {
    exige(c, 'apps.conectar')
    const ws = c.get('workspace')
    const i = doWs(db.integracao(c.req.param('id')), ws)
    db.revogaIntegracao(i.id)
    db.registra({
      workspaceId: ws.id,
      tipo: 'integracao.revogada',
      atorTipo: 'pessoa',
      atorId: c.get('pessoa').id,
      resumo: `Disconnected the app ${i.nome}`,
      dados: { integracaoId: i.id },
    })
    avisa(ws.id, { tipo: 'integracoes', workspaceId: ws.id })
    return c.json({ ok: true })
  })
}
