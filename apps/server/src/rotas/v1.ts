import type { Agente, Id, Integracao } from '@broto/tipos'
import type { Context } from 'hono'
import { z } from 'zod'
import { hashDoToken } from '../auth'
import type { Contexto } from '../http/contexto'
import { corpo, ErroPedido } from '../http/pedido'
import { Limitador, recusaComEspera } from '../limite'

export function rotas({ app, db, avisa, motor, ipDe, porTokenIp }: Contexto) {
  const porIntegracao = new Limitador(60, 60_000)
  const integracaoDe = (c: Context) => {
    const cab = c.req.header('authorization') ?? ''
    const token = /^Bearer\s+(brti_[\w-]{20,80})$/.exec(cab.trim())?.[1]
    const i = token ? db.integracaoDoToken(hashDoToken(token)) : null
    if (!i) {
      porTokenIp.falhou(ipDe(c))
      throw new ErroPedido(401, 'Invalid or revoked integration token.')
    }
    return i
  }
  const canaisDa = (i: Integracao) =>
    db.canais(i.workspaceId).filter((x) => i.canais.includes(x.id) && !x.arquivada)

  app.get('/api/v1/canais', (c) => {
    const i = integracaoDe(c)
    return c.json(canaisDa(i).map((x) => ({ id: x.id, nome: x.nome })))
  })

  app.post('/api/v1/mensagens', async (c) => {
    const i = integracaoDe(c)
    const espera = porIntegracao.espera(i.id)
    if (espera) return recusaComEspera(c, espera)
    porIntegracao.falhou(i.id)
    const b = await corpo(
      c,
      z.object({
        canal: z.string().trim().min(1).max(120),
        texto: z.string().trim().min(1).max(8000),
        threadId: z.string().max(80).optional(),
      }),
    )
    const alvo = b.canal.replace(/^#/, '').toLowerCase()
    const canal = canaisDa(i).find((x) => x.id === b.canal || x.nome.toLowerCase() === alvo)
    if (!canal) throw new ErroPedido(403, 'This integration does not write to that channel.')
    if (b.threadId) {
      const raiz = db.mensagem(b.threadId)
      if (!raiz || raiz.conversaId !== canal.id)
        throw new ErroPedido(400, 'That conversation does not belong to this channel.')
    }
    const m = db.criaMensagem({
      conversaId: canal.id,
      threadId: b.threadId ?? null,
      autorTipo: 'integracao',
      autorId: i.id,
      texto: b.texto,
    })
    db.usouIntegracao(i.id)
    avisa(i.workspaceId, { tipo: 'mensagem', conversaId: canal.id, mensagem: m })
    const alvos = new Map<Id, Agente>()
    for (const [, n] of b.texto.matchAll(/@([\p{L}\d_-]+)/gu)) {
      const a = n ? db.agentePorNome(i.workspaceId, n) : null
      if (a && !a.arquivado) {
        alvos.set(a.id, a)
        db.adicionaParticipante(canal.id, { tipo: 'agente', id: a.id })
      }
    }
    for (const [id, modo] of Object.entries(canal.respostas ?? {})) {
      if (modo === 'nunca') alvos.delete(id)
      else if (modo === 'sempre' && !alvos.has(id)) {
        const a = db.agente(id)
        if (a && !a.arquivado && a.workspaceId === i.workspaceId) alvos.set(a.id, a)
      }
    }
    for (const a of alvos.values())
      motor.recebe({
        workspaceId: i.workspaceId,
        agenteId: a.id,
        tipo: 'mensagem',
        chave: `integracao:${m.id}:${a.id}`,
        conversaId: canal.id,
        ...(b.threadId ? { threadId: b.threadId } : {}),
        texto: `${i.nome} (app de fora, não é uma pessoa) escreveu em #${canal.nome}: ${b.texto}`,
        titulo: b.texto.slice(0, 80),
      })
    db.registra({
      workspaceId: i.workspaceId,
      tipo: 'integracao.mensagem',
      atorTipo: 'sistema',
      atorId: null,
      resumo: `${i.nome} escreveu em #${canal.nome}`,
      dados: { integracaoId: i.id, mensagemId: m.id, agentes: [...alvos.keys()] },
    })
    return c.json({ id: m.id, canal: { id: canal.id, nome: canal.nome } }, 201)
  })
}
