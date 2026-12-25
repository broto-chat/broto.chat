import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { caminhoDoAnexo, escopoDoMotor } from '@broto/engine'
import {
  type Agent,
  type Conversation,
  canReduce,
  countPoll,
  englishGroup,
  exportTranslator,
  type Id,
  type Message,
  markdownConversation,
  REACTION_EMOJIS,
  UNDO_SCOPE_MS,
  type Workspace,
} from '@broto/types'
import { z } from 'zod'
import type { RouteContext } from '../http/context'
import { attachmentName, attachmentType } from '../http/file'
import { requestLanguage } from '../http/language'
import { body, RequestError } from '../http/request'
import { listAcceptingOld } from '../http/schemas'

export function conversationsRoutes({
  app,
  w,
  cfg,
  db,
  avisa,
  motor,
  relogios,
  exige,
  exigeNoCanal,
  exigeFalar,
  conversaVisivel,
}: RouteContext) {
  const channelName = (s: string) => s.replace(/^#+/, '').trim().toLowerCase().replace(/\s+/g, '-')
  const requireFreeName = (workspaceId: Id, name: string, otherThat?: Id) => {
    const target = channelName(name)
    if (db.channels(workspaceId).some((x) => x.id !== otherThat && channelName(x.nome) === target))
      throw new RequestError(409, 'A #{channel} already exists.', { channel: target })
  }

  w.post('/conversations', async (c) => {
    const ws = c.get('workspace')
    exige(c, 'canais.criar')
    const b = await body(
      c,
      z.object({
        nome: z
          .string()
          .trim()
          .min(1)
          .max(60)
          .transform(channelName)
          .refine((s) => s.length > 0, 'Give the channel a name.'),
        descricao: z.string().max(300).default(''),
        agentes: z.array(z.string()).default([]),
      }),
    )
    requireFreeName(ws.id, b.nome)
    const all = db.members(ws.id).map((m) => ({ tipo: 'person' as const, id: m.id }))
    const agents = b.agentes
      .filter((id) => db.agent(id)?.workspaceId === ws.id)
      .map((id) => ({ tipo: 'agent' as const, id }))
    const conversation = db.createConversation(ws.id, 'channel', b.nome, [...all, ...agents], {
      descricao: b.descricao,
    })
    avisa(ws.id, { tipo: 'conversa', conversa: conversation })
    return c.json(conversation, 201)
  })

  w.post('/quick-conversation', (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const existing = db.fastConversation(ws.id, p.id)
    if (existing) return c.json(existing)
    const seiva = ws.ajustes.principalId ? db.agent(ws.ajustes.principalId) : null
    if (!seiva || seiva.arquivado || seiva.workspaceId !== ws.id)
      throw new RequestError(409, 'This workspace does not have Seiva yet.')
    exigeFalar(c, seiva)
    const fresh = db.createFastConversation(ws.id, p.id, seiva)
    avisa(ws.id, { tipo: 'conversa', conversa: fresh })
    return c.json(fresh, 201)
  })

  w.get('/cards/:id', (c) => {
    const ws = c.get('workspace')
    const k = db.card(c.req.param('id'))
    if (!k || k.workspaceId !== ws.id) throw new RequestError(404, 'Card not found.')
    conversaVisivel(c, k.conversaId)
    return c.json(k)
  })

  w.post('/cards/:id/action', async (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const b = await body(c, z.object({ acaoId: z.string().min(1).max(100) }))
    const k = db.card(c.req.param('id'))
    if (!k || k.workspaceId !== ws.id || k.pessoaId !== p.id) throw new RequestError(404, 'Card not found.')
    conversaVisivel(c, k.conversaId)
    const button = k.cartao.acoes.find((x) => x.acaoId === b.acaoId)
    if (!button) throw new RequestError(404, 'That button does not exist on this card.')
    const r = db.runCardAction(
      k.id,
      button.acaoId,
      p.id,
      () => {
        if (button.acao === 'abrir') return { acao: 'abrir', abrir: button.alvo ?? '' }
        if (button.acao === 'ver_na_tela') return { acao: 'ver_na_tela', rota: button.alvo ?? '' }
        return { acao: 'aprovar', encaminhado: 'aprovacao', alvo: button.alvo ?? '' }
      },
      button.acao === 'aprovar',
    )
    if (!r.ok) {
      if (r.motivo === 'fechado')
        throw new RequestError(409, 'This card has already been resolved or has expired.')
      throw new RequestError(404, 'Card not found.')
    }
    if (!r.repetida)
      db.register({
        workspaceId: ws.id,
        tipo: 'cartao.acao',
        atorTipo: 'person',
        atorId: p.id,
        resumo: `Used the ${button.acao} button on a card`,
        dados: { cartaoId: k.id, acao: button.acao },
      })
    return c.json({ ...r.resultado, repetida: r.repetida })
  })

  w.get('/conversations/:id', (c) => {
    const conversation = conversaVisivel(c, c.req.param('id'))
    return c.json({ conversa: conversation, participantes: db.participants(conversation.id) })
  })

  const conversationAgent = (conversation: Conversation, agentId: Id): Agent => {
    const a = db.agent(agentId)
    const self =
      conversation.agenteId === agentId ||
      db.participants(conversation.id).some((x) => x.tipo === 'agent' && x.id === agentId)
    if (!a || a.workspaceId !== conversation.workspaceId || !self)
      throw new RequestError(404, 'The agent is not in this conversation.')
    return a
  }
  const nowScope = (conversation: Conversation, a: Agent) => {
    const ws = db.workspace(conversation.workspaceId) as Workspace
    const machineId = a.maquinaId ?? ws.ajustes.maquinaPadraoId ?? null
    return escopoDoMotor(
      { ...a, maquinaId: machineId },
      ws.ajustes.principalId ?? null,
      db.conversationReductions(conversation.id, a.id),
    )
  }

  w.get('/conversations/:id/scope', (c) => {
    const conversation = conversaVisivel(c, c.req.param('id'))
    const only = c.req.query('agente')
    const ids = only
      ? [only]
      : [
          ...new Set([
            ...(conversation.agenteId ? [conversation.agenteId] : []),
            ...db
              .participants(conversation.id)
              .filter((x) => x.tipo === 'agent')
              .map((x) => x.id),
          ]),
        ]
    return c.json(
      ids.map((id) => {
        const a = conversationAgent(conversation, id)
        return { agenteId: a.id, escopo: nowScope(conversation, a) }
      }),
    )
  })

  w.post('/conversations/:id/scope/reduce', async (c) => {
    const conversation = conversaVisivel(c, c.req.param('id'))
    const b = await body(
      c,
      z.object({
        agenteId: z.string().min(1).max(80),
        grupo: z.string().min(1).max(40).transform(englishGroup),
        acesso: listAcceptingOld('agents.access', ['none', 'read', 'write']),
      }),
    )
    exigeNoCanal(c, conversation, 'gerenciar')
    const a = conversationAgent(conversation, b.agenteId)
    const before = nowScope(conversation, a)
    if (before.restrito) throw new RequestError(409, "Could not read this conversation's scope. Try again.")
    const item = [...before.pode, ...before.naoPode].find((x) => x.grupo === b.grupo)
    if (!item) throw new RequestError(400, 'Unknown tool group.')
    if (!canReduce(item.acesso, b.acesso))
      throw new RequestError(400, 'You can only reduce here. To widen, ask for approval.')
    const p = c.get('pessoa')
    db.reduceConversation(conversation.id, a.id, b.grupo, b.acesso, p.id)
    db.register({
      workspaceId: conversation.workspaceId,
      tipo: 'conversa.escopo.reduzido',
      atorTipo: 'person',
      atorId: p.id,
      resumo: `Reduced ${item.nome} of ${a.nome} in this conversation`,
      dados: { conversaId: conversation.id, agenteId: a.id, grupo: b.grupo, de: item.acesso, para: b.acesso },
    })
    avisa(conversation.workspaceId, { tipo: 'escopo', conversaId: conversation.id, agenteId: a.id })
    return c.json({ escopo: nowScope(conversation, a), desfazerAte: Date.now() + UNDO_SCOPE_MS })
  })

  w.post('/conversations/:id/scope/undo', async (c) => {
    const conversation = conversaVisivel(c, c.req.param('id'))
    const b = await body(
      c,
      z.object({ agenteId: z.string().min(1).max(80), grupo: z.string().min(1).max(40) }),
    )
    const a = conversationAgent(conversation, b.agenteId)
    const r = db.conversationReduction(conversation.id, a.id, b.grupo)
    const p = c.get('pessoa')
    if (!r || r.pessoaId !== p.id || Date.now() - r.criadoEm > UNDO_SCOPE_MS)
      throw new RequestError(409, 'This reduction can no longer be undone.')
    db.conversationReductionRollback(conversation.id, a.id, b.grupo)
    db.register({
      workspaceId: conversation.workspaceId,
      tipo: 'conversa.escopo.desfeito',
      atorTipo: 'person',
      atorId: p.id,
      resumo: `Undid the reduction of ${a.nome} in this conversation`,
      dados: { conversaId: conversation.id, agenteId: a.id, grupo: b.grupo, voltouPara: r.anterior },
    })
    avisa(conversation.workspaceId, { tipo: 'escopo', conversaId: conversation.id, agenteId: a.id })
    return c.json({ escopo: nowScope(conversation, a) })
  })

  w.patch('/conversations/:id', async (c) => {
    const conversation = conversaVisivel(c, c.req.param('id'))
    const b = await body(
      c,
      z.object({
        nome: z.string().trim().min(1).max(60).optional(),
        descricao: z.string().max(300).optional(),
        permissoes: z
          .array(
            z.object({
              alvo: z.string().max(80),
              enviar: z.enum(['permitir', 'negar']).optional(),
              chamar: z.enum(['permitir', 'negar']).optional(),
              gerenciar: z.enum(['permitir', 'negar']).optional(),
            }),
          )
          .max(200)
          .optional(),
        arquivada: z.boolean().optional(),
        respostas: z.record(z.string(), z.enum(['chamado', 'sempre', 'nunca'])).optional(),
      }),
    )
    exigeNoCanal(c, conversation, 'gerenciar')
    if (b.nome && conversation.tipo === 'channel')
      requireFreeName(conversation.workspaceId, b.nome, conversation.id)
    if ((b.arquivada !== undefined || b.respostas) && conversation.tipo !== 'channel')
      throw new RequestError(400, 'Only channels can be archived or have a reply mode.')
    if (b.respostas) {
      for (const id of Object.keys(b.respostas))
        if (db.agent(id)?.workspaceId !== conversation.workspaceId)
          throw new RequestError(400, 'Agent that is not on this team.')
      b.respostas = Object.fromEntries(Object.entries(b.respostas).filter(([, m]) => m !== 'chamado'))
      db.register({
        workspaceId: conversation.workspaceId,
        tipo: 'conversa.respostas',
        atorTipo: 'person',
        atorId: c.get('pessoa').id,
        resumo: `Changed how agents reply in #${conversation.nome}`,
        dados: { conversaId: conversation.id, antes: conversation.respostas ?? {} },
      })
    }
    if (b.arquivada !== undefined && b.arquivada !== Boolean(conversation.arquivada)) {
      db.register({
        workspaceId: conversation.workspaceId,
        tipo: b.arquivada ? 'conversa.arquivada' : 'conversa.desarquivada',
        atorTipo: 'person',
        atorId: c.get('pessoa').id,
        resumo: `${b.arquivada ? 'Archived' : 'Unarchived'} the channel #${conversation.nome}`,
        dados: { conversaId: conversation.id },
      })
    }
    if (b.permissoes) {
      if (c.get('cargo') !== 'owner') {
        const members = db.members(conversation.workspaceId)
        const above = (target: string) =>
          target === 'cargo:admin' ||
          target === 'cargo:dono' ||
          members.some(
            (m) =>
              target === `pessoa:${m.id}` &&
              (m.cargo === 'owner' || (m.cargo === 'admin' && c.get('cargo') !== 'admin')),
          )
        const before = conversation.permissoes ?? []
        const touched = [...b.permissoes, ...before].filter(
          (e) =>
            JSON.stringify(before.find((x) => x.alvo === e.alvo)) !==
            JSON.stringify(b.permissoes?.find((x) => x.alvo === e.alvo)),
        )
        if (touched.some((e) => above(e.alvo)))
          throw new RequestError(403, 'You can only change permissions for roles and people below you.')
      }
      db.register({
        workspaceId: conversation.workspaceId,
        tipo: 'conversa.permissoes',
        atorTipo: 'person',
        atorId: c.get('pessoa').id,
        resumo: `Changed the permissions of #${conversation.nome}`,
        dados: { conversaId: conversation.id, antes: conversation.permissoes ?? [] },
      })
    }
    const fresh = db.updateConversation(conversation.id, b)
    if (fresh) avisa(conversation.workspaceId, { tipo: 'conversa', conversa: fresh })
    return c.json(fresh)
  })

  w.delete('/conversations/:id', (c) => {
    const ws = c.get('workspace')
    const conversation = conversaVisivel(c, c.req.param('id'))
    if (conversation.tipo !== 'channel') throw new RequestError(400, 'Only channels can be deleted.')
    exigeNoCanal(c, conversation, 'gerenciar')
    db.deleteConversation(conversation.id)
    db.register({
      workspaceId: ws.id,
      tipo: 'conversa.apagada',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Deleted the channel #${conversation.nome}`,
      dados: { conversaId: conversation.id },
    })
    return c.json({ ok: true })
  })

  w.get('/messages/search', (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const q = (c.req.query('q') ?? '').slice(0, 200)
    const from = c.req.query('de') || undefined
    const at = c.req.query('em') || undefined
    const findings = db.messageSearch(ws.id, p.id, q, {
      ...(from ? { autorId: from } : {}),
      ...(at ? { conversaId: at } : {}),
    })
    return c.json(
      findings.map(({ mensagem: m, trecho }) => ({
        id: m.id,
        conversaId: m.conversaId,
        threadId: m.threadId,
        autorTipo: m.autorTipo,
        autorId: m.autorId,
        criadoEm: m.criadoEm,
        trecho,
      })),
    )
  })

  w.patch('/messages/:id', async (c) => {
    const ws = c.get('workspace')
    const m = db.message(c.req.param('id'))
    if (!m) throw new RequestError(404, 'Message not found.')
    conversaVisivel(c, m.conversaId)
    if (m.autorTipo !== 'person' || m.autorId !== c.get('pessoa').id)
      throw new RequestError(403, 'You can only edit your own messages.')
    const b = await body(c, z.object({ texto: z.string().trim().min(1).max(20_000) }))
    const fresh = db.updateMessage(m.id, { texto: b.texto }) as typeof m
    avisa(ws.id, { tipo: 'mensagem-alterada', conversaId: m.conversaId, mensagem: fresh })
    return c.json(fresh)
  })

  const closePoll = (m: Message) => {
    const i = m.partes.findIndex((x) => x.tipo === 'poll')
    const e = m.partes[i]
    if (e?.tipo !== 'poll' || e.fechada) return
    const parts = m.partes.map((x, j) => (j === i ? { ...e, fechada: true } : x))
    const fresh = db.updateMessage(m.id, { partes: parts }) as Message
    const conversation = db.conversation(m.conversaId)
    if (!conversation) return
    avisa(conversation.workspaceId, { tipo: 'mensagem-alterada', conversaId: m.conversaId, mensagem: fresh })
    const agent = m.autorTipo === 'agent' && m.autorId ? db.agent(m.autorId) : null
    if (!agent || agent.arquivado) return
    const { porOpcao, votantes } = countPoll(e)
    const nameOf = (id: Id) => db.person(id)?.nome ?? 'someone'
    const lines = e.opcoes.map(
      (o, k) =>
        `- ${o}: ${(porOpcao[k] ?? []).length}${(porOpcao[k] ?? []).length ? ` (${(porOpcao[k] ?? []).map(nameOf).join(', ')})` : ''}`,
    )
    motor.receive({
      workspaceId: conversation.workspaceId,
      agenteId: agent.id,
      tipo: 'message',
      chave: `enquete:${m.id}`,
      conversaId: m.conversaId,
      threadId: m.threadId,
      texto: `The poll "${e.pergunta}" closed with ${votantes} ${votantes === 1 ? 'vote' : 'votes'}:
${lines.join('\n')}
Go ahead with what the group decided.`,
      titulo: `Resultado: ${e.pergunta}`.slice(0, 80),
    })
  }
  const checkPollDeadlines = () => {
    const now = Date.now()
    for (const m of db.messagesWithOpenPoll()) {
      const e = m.partes.find((x) => x.tipo === 'poll')
      if (e?.tipo === 'poll' && !e.fechada && e.fechaEm <= now) closePoll(m)
    }
  }
  checkPollDeadlines()
  relogios.aCada(checkPollDeadlines, 60_000)

  w.post('/messages/:id/reaction', async (c) => {
    const p = c.get('pessoa')
    const m = db.message(c.req.param('id'))
    if (!m) throw new RequestError(404, 'Message not found.')
    const conversation = conversaVisivel(c, m.conversaId)
    if (conversation.arquivada)
      throw new RequestError(409, 'This channel is archived. Unarchive it to react.')
    exigeNoCanal(c, conversation, 'enviar')
    const b = await body(c, z.object({ emoji: z.enum(REACTION_EMOJIS), por: z.boolean().optional() }))
    db.toggleReaction(m.id, { tipo: 'person', id: p.id }, b.emoji, b.por)
    const fresh = db.message(m.id) as Message
    avisa(conversation.workspaceId, { tipo: 'mensagem-alterada', conversaId: m.conversaId, mensagem: fresh })
    return c.json(fresh)
  })

  w.post('/messages/:id/vote', async (c) => {
    const p = c.get('pessoa')
    const m = db.message(c.req.param('id'))
    if (!m) throw new RequestError(404, 'Message not found.')
    const conversation = conversaVisivel(c, m.conversaId)
    const i = m.partes.findIndex((x) => x.tipo === 'poll')
    const e = m.partes[i]
    if (e?.tipo !== 'poll') throw new RequestError(404, 'This message has no poll.')
    if (e.fechada || e.fechaEm <= Date.now()) throw new RequestError(409, 'The poll has already closed.')
    if (!db.participants(conversation.id).some((x) => x.tipo === 'person' && x.id === p.id))
      throw new RequestError(403, 'Only people in the conversation can vote.')
    const b = await body(c, z.object({ opcoes: z.array(z.number().int().min(0)).max(8) }))
    const choices = [...new Set(b.opcoes)].filter((k) => k < e.opcoes.length).sort((x, y) => x - y)
    if (!e.multipla && choices.length > 1) throw new RequestError(400, 'This poll accepts only one option.')
    const votes = { ...e.votos }
    if (choices.length) votes[p.id] = choices
    else delete votes[p.id]
    const parts = m.partes.map((x, j) => (j === i ? { ...e, votos: votes } : x))
    const fresh = db.updateMessage(m.id, { partes: parts }) as Message
    avisa(conversation.workspaceId, { tipo: 'mensagem-alterada', conversaId: m.conversaId, mensagem: fresh })
    const people = db.participants(conversation.id).filter((x) => x.tipo === 'person').length
    if (people > 0 && Object.keys(votes).length >= people) closePoll(fresh)
    return c.json(db.message(m.id))
  })

  w.post('/messages/:id/choice', async (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const m = db.message(c.req.param('id'))
    if (!m) throw new RequestError(404, 'Message not found.')
    const conversation = conversaVisivel(c, m.conversaId)
    const i = m.partes.findIndex((x) => x.tipo === 'choices')
    const card = m.partes[i]
    if (m.autorTipo !== 'agent' || !card || card.tipo !== 'choices')
      throw new RequestError(404, 'This message has no options.')
    const b = await body(c, z.object({ opcao: z.number().int().min(0) }))
    const option = card.opcoes[b.opcao]
    if (option === undefined) throw new RequestError(400, 'Invalid option.')
    if (card.resposta) throw new RequestError(409, 'Someone has already answered.')
    const before = m.partes
    const parts = before.map((x, j) =>
      j === i ? { ...card, resposta: { pessoaId: p.id, opcao: b.opcao, em: Date.now() } } : x,
    )
    db.updateMessage(m.id, { partes: parts })
    const agent = m.autorId ? db.agent(m.autorId) : null
    const call = conversation.tipo === 'channel' && agent ? `@${agent.nome} ` : ''
    const text = `> ${card.pergunta.replace(/\n+/g, ' ')}\n${call}${option}`
    const h = new Headers(c.req.raw.headers)
    h.set('content-type', 'application/json')
    h.delete('content-length')
    const r = await app.request(`/api/w/${ws.id}/conversations/${conversation.id}/messages`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ texto: text, threadId: m.threadId }),
    })
    if (!r.ok) {
      db.updateMessage(m.id, { partes: before })
      return new Response(r.body, { status: r.status, headers: r.headers })
    }
    const fresh = db.message(m.id) as typeof m
    avisa(ws.id, { tipo: 'mensagem-alterada', conversaId: m.conversaId, mensagem: fresh })
    return c.json({ mensagem: fresh, resposta: await r.json() })
  })

  w.post('/conversations/:id/redo', async (c) => {
    const ws = c.get('workspace')
    const conversation = conversaVisivel(c, c.req.param('id'))
    const b = await body(c, z.object({ threadId: z.string().nullable().default(null) }))
    const msgs = db.messages(conversation.id, b.threadId ? { threadId: b.threadId } : { limite: 50 })
    const request = [...msgs].reverse().find((m) => m.autorTipo === 'person')
    if (!request) throw new RequestError(400, 'There is no request to redo.')
    if (request.autorId !== c.get('pessoa').id)
      throw new RequestError(403, 'Only the person who made this request can ask again.')
    const agentId =
      conversation.agenteId ??
      [...msgs].reverse().find((m) => m.autorTipo === 'agent' && m.criadoEm > request.criadoEm)?.autorId
    const a = agentId ? db.agent(agentId) : null
    if (!a || a.arquivado) throw new RequestError(400, 'No agent to redo.')
    if (conversation.arquivada)
      throw new RequestError(409, 'This channel is archived. Unarchive it to write.')
    exigeNoCanal(c, conversation, 'enviar')
    if (conversation.tipo === 'channel') exigeNoCanal(c, conversation, 'chamar')
    exigeFalar(c, a)
    const e = db.createRun({
      workspaceId: ws.id,
      agenteId: a.id,
      conversaId: conversation.id,
      threadId: b.threadId,
      pessoaId: c.get('pessoa').id,
      pedido: `${request.texto}

(Do it again: the previous answer was not good enough.)`,
      titulo: request.texto.slice(0, 80),
    })
    motor.enqueue(e)
    return c.json(e, 201)
  })

  w.post('/conversations/:id/participants', async (c) => {
    const conversation = conversaVisivel(c, c.req.param('id'))
    const b = await body(
      c,
      z.object({
        tipo: listAcceptingOld('participants.type', ['person', 'agent']),
        id: z.string(),
        remover: z.boolean().default(false),
      }),
    )
    if (b.remover) db.removeParticipant(conversation.id, b)
    else db.addParticipant(conversation.id, b)
    avisa(conversation.workspaceId, { tipo: 'conversa', conversa: conversation })
    return c.json(db.participants(conversation.id))
  })

  w.get('/conversations/:id/messages', (c) => {
    const conversation = conversaVisivel(c, c.req.param('id'))
    const thread = c.req.query('thread')
    const before = c.req.query('antes')
    return c.json(
      db.messages(conversation.id, {
        ...(thread ? { threadId: thread } : {}),
        ...(before ? { antes: Number(before) } : {}),
      }),
    )
  })

  w.get('/conversations/:id/export', (c) => {
    const ws = c.get('workspace')
    const conversation = conversaVisivel(c, c.req.param('id'))
    const thread = c.req.query('thread') || null
    let ms: Message[]
    if (thread) {
      const root = db.message(thread)
      if (!root || root.conversaId !== conversation.id) throw new RequestError(404, 'Thread not found.')
      ms = db.messages(conversation.id, { threadId: thread })
    } else {
      ms = []
      let before: number | undefined
      while (ms.length < 10_000) {
        const page = db.messages(conversation.id, { ...(before ? { antes: before } : {}), limite: 500 })
        ms = [...page, ...ms]
        if (page.length < 500) break
        before = page[0]?.criadoEm
      }
    }
    const language = requestLanguage(c)
    const { t } = exportTranslator(language)
    const names = new Map<string, string>()
    const author = (m: Message) => {
      const k = `${m.autorTipo}:${m.autorId}`
      if (!names.has(k))
        names.set(
          k,
          (m.autorTipo === 'person' && m.autorId && db.person(m.autorId)?.nome) ||
            (m.autorTipo === 'agent' && m.autorId && db.agent(m.autorId)?.nome) ||
            (m.autorTipo === 'integration' && m.autorId && db.integration(m.autorId)?.nome) ||
            (m.autorTipo === 'system' ? 'broto' : t('chatMd.someone')),
        )
      return names.get(k) as string
    }
    const agent = conversation.agenteId ? db.agent(conversation.agenteId) : null
    const conversationName =
      conversation.tipo === 'channel'
        ? `#${conversation.nome}`
        : agent
          ? t('chatMd.titleWithAgent', { name: agent.nome })
          : conversation.nome || t('chatMd.title')
    const md = markdownConversation({
      idioma: language,
      titulo: thread ? t('chatMd.titleThread', { name: conversationName }) : conversationName,
      onde: ws.nome,
      fuso: ws.ajustes.fuso,
      exportadaEm: Date.now(),
      mensagens: ms.map((m) => ({ autor: author(m), mensagem: m })),
    })
    db.register({
      workspaceId: ws.id,
      tipo: 'conversa.exportada',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Exported ${thread ? 'a thread of ' : ''}${conversationName} as Markdown`,
      dados: { conversaId: conversation.id, ...(thread ? { threadId: thread } : {}), mensagens: ms.length },
    })
    const file = `${
      conversationName
        .replace(/^#/, '')
        .replace(/[^\p{L}\p{N}._ -]+/gu, '')
        .trim()
        .slice(0, 60) || t('chatMd.fileName')
    }.md`
    return new Response(md, {
      headers: {
        'content-type': 'text/markdown; charset=utf-8',
        'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(file)}`,
        'x-content-type-options': 'nosniff',
        'cache-control': 'no-store',
      },
    })
  })

  w.post('/conversations/:id/read', (c) => {
    const conversation = conversaVisivel(c, c.req.param('id'))
    db.readMark(conversation.id, c.get('pessoa').id)
    return c.json({ ok: true })
  })

  w.post('/conversations/:id/attachments', async (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const conversation = conversaVisivel(c, c.req.param('id'))
    if (conversation.arquivada)
      throw new RequestError(409, 'This channel is archived. Unarchive it to write.')
    exigeNoCanal(c, conversation, 'enviar')
    const type = (c.req.header('content-type') ?? '').split(';')[0]?.trim().toLowerCase()
    if (type !== 'application/octet-stream')
      throw new RequestError(415, 'Send the file as application/octet-stream.')
    const fileName = attachmentName(decodeURIComponent(c.req.header('x-nome') ?? ''))
    if (!fileName) throw new RequestError(400, 'The file name is missing.')
    const data = new Uint8Array(await c.req.arrayBuffer())
    if (!data.length) throw new RequestError(400, 'Empty file.')
    const mime = attachmentType(c.req.header('x-tipo') ?? '', fileName)
    const a = db.createAttachment({
      workspaceId: ws.id,
      conversaId: conversation.id,
      pessoaId: p.id,
      nome: fileName,
      mime,
      tamanho: data.length,
    })
    const target = caminhoDoAnexo(cfg.DATA_DIR, ws.id, a.id)
    await mkdir(join(target, '..'), { recursive: true })
    await writeFile(target, data, { mode: 0o600 })
    return c.json(a)
  })

  w.get('/attachments/:id', async (c) => {
    const ws = c.get('workspace')
    const a = db.attachment(c.req.param('id'))
    if (!a || a.workspaceId !== ws.id) throw new RequestError(404, 'Attachment not found.')
    conversaVisivel(c, a.conversaId)
    const data = await readFile(caminhoDoAnexo(cfg.DATA_DIR, ws.id, a.id)).catch(() => null)
    if (!data) throw new RequestError(404, 'Attachment not found.')
    const image = /^image\/(png|jpeg|webp|gif)$/.test(a.mime)
    return new Response(data, {
      headers: {
        'content-type': image ? a.mime : 'application/octet-stream',
        'content-disposition': `${image ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(a.nome)}`,
        'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'; sandbox",
        'cache-control': 'private, max-age=86400',
      },
    })
  })
}
