import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { caminhoDoAnexo, escopoDoMotor } from '@broto/engine'
import {
  type Agent,
  type Conversation,
  canReduce,
  countPoll,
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
import { body, RequestError } from '../http/request'
import { listAcceptingOld } from '../http/schemas'

export function rotas({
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
  const nomeDeCanal = (s: string) => s.replace(/^#+/, '').trim().toLowerCase().replace(/\s+/g, '-')
  const exigeNomeLivre = (workspaceId: Id, nome: string, outroQue?: Id) => {
    const alvo = nomeDeCanal(nome)
    if (db.channels(workspaceId).some((x) => x.id !== outroQue && nomeDeCanal(x.nome) === alvo))
      throw new RequestError(409, 'A #{channel} already exists.', { channel: alvo })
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
          .transform(nomeDeCanal)
          .refine((s) => s.length > 0, 'Give the channel a name.'),
        descricao: z.string().max(300).default(''),
        agentes: z.array(z.string()).default([]),
      }),
    )
    exigeNomeLivre(ws.id, b.nome)
    const todos = db.members(ws.id).map((m) => ({ tipo: 'person' as const, id: m.id }))
    const agentes = b.agentes
      .filter((id) => db.agent(id)?.workspaceId === ws.id)
      .map((id) => ({ tipo: 'agent' as const, id }))
    const conv = db.createConversation(ws.id, 'channel', b.nome, [...todos, ...agentes], {
      descricao: b.descricao,
    })
    avisa(ws.id, { tipo: 'conversa', conversa: conv })
    return c.json(conv, 201)
  })

  w.post('/quick-conversation', (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const existente = db.fastConversation(ws.id, p.id)
    if (existente) return c.json(existente)
    const seiva = ws.ajustes.principalId ? db.agent(ws.ajustes.principalId) : null
    if (!seiva || seiva.arquivado || seiva.workspaceId !== ws.id)
      throw new RequestError(409, 'This workspace does not have Seiva yet.')
    exigeFalar(c, seiva)
    const nova = db.createFastConversation(ws.id, p.id, seiva)
    avisa(ws.id, { tipo: 'conversa', conversa: nova })
    return c.json(nova, 201)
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
    const botao = k.cartao.acoes.find((x) => x.acaoId === b.acaoId)
    if (!botao) throw new RequestError(404, 'That button does not exist on this card.')
    const r = db.runCardAction(
      k.id,
      botao.acaoId,
      p.id,
      () => {
        if (botao.acao === 'abrir') return { acao: 'abrir', abrir: botao.alvo ?? '' }
        if (botao.acao === 'ver_na_tela') return { acao: 'ver_na_tela', rota: botao.alvo ?? '' }
        return { acao: 'aprovar', encaminhado: 'aprovacao', alvo: botao.alvo ?? '' }
      },
      botao.acao === 'aprovar',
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
        resumo: `Used the ${botao.acao} button on a card`,
        dados: { cartaoId: k.id, acao: botao.acao },
      })
    return c.json({ ...r.resultado, repetida: r.repetida })
  })

  w.get('/conversations/:id', (c) => {
    const conv = conversaVisivel(c, c.req.param('id'))
    return c.json({ conversa: conv, participantes: db.participants(conv.id) })
  })

  const agenteDaConversa = (conv: Conversation, agenteId: Id): Agent => {
    const a = db.agent(agenteId)
    const esta =
      conv.agenteId === agenteId ||
      db.participants(conv.id).some((x) => x.tipo === 'agent' && x.id === agenteId)
    if (!a || a.workspaceId !== conv.workspaceId || !esta)
      throw new RequestError(404, 'The agent is not in this conversation.')
    return a
  }
  const escopoAgora = (conv: Conversation, a: Agent) => {
    const ws = db.workspace(conv.workspaceId) as Workspace
    return escopoDoMotor(a, ws.ajustes.principalId ?? null, db.conversationReductions(conv.id, a.id))
  }

  w.get('/conversations/:id/scope', (c) => {
    const conv = conversaVisivel(c, c.req.param('id'))
    const so = c.req.query('agente')
    const ids = so
      ? [so]
      : [
          ...new Set([
            ...(conv.agenteId ? [conv.agenteId] : []),
            ...db
              .participants(conv.id)
              .filter((x) => x.tipo === 'agent')
              .map((x) => x.id),
          ]),
        ]
    return c.json(
      ids.map((id) => {
        const a = agenteDaConversa(conv, id)
        return { agenteId: a.id, escopo: escopoAgora(conv, a) }
      }),
    )
  })

  w.post('/conversations/:id/scope/reduce', async (c) => {
    const conv = conversaVisivel(c, c.req.param('id'))
    const b = await body(
      c,
      z.object({
        agenteId: z.string().min(1).max(80),
        grupo: z.string().min(1).max(40),
        acesso: z.enum(['nenhum', 'ler', 'escrever']),
      }),
    )
    exigeNoCanal(c, conv, 'gerenciar')
    const a = agenteDaConversa(conv, b.agenteId)
    const antes = escopoAgora(conv, a)
    if (antes.restrito) throw new RequestError(409, "Could not read this conversation's scope. Try again.")
    const item = [...antes.pode, ...antes.naoPode].find((x) => x.grupo === b.grupo)
    if (!item) throw new RequestError(400, 'Unknown tool group.')
    if (!canReduce(item.acesso, b.acesso))
      throw new RequestError(400, 'You can only reduce here. To widen, ask for approval.')
    const p = c.get('pessoa')
    db.reduceConversation(conv.id, a.id, b.grupo, b.acesso, p.id)
    db.register({
      workspaceId: conv.workspaceId,
      tipo: 'conversa.escopo.reduzido',
      atorTipo: 'person',
      atorId: p.id,
      resumo: `Reduced ${item.nome} of ${a.nome} in this conversation`,
      dados: { conversaId: conv.id, agenteId: a.id, grupo: b.grupo, de: item.acesso, para: b.acesso },
    })
    avisa(conv.workspaceId, { tipo: 'escopo', conversaId: conv.id, agenteId: a.id })
    return c.json({ escopo: escopoAgora(conv, a), desfazerAte: Date.now() + UNDO_SCOPE_MS })
  })

  w.post('/conversations/:id/scope/undo', async (c) => {
    const conv = conversaVisivel(c, c.req.param('id'))
    const b = await body(
      c,
      z.object({ agenteId: z.string().min(1).max(80), grupo: z.string().min(1).max(40) }),
    )
    const a = agenteDaConversa(conv, b.agenteId)
    const r = db.conversationReduction(conv.id, a.id, b.grupo)
    const p = c.get('pessoa')
    if (!r || r.pessoaId !== p.id || Date.now() - r.criadoEm > UNDO_SCOPE_MS)
      throw new RequestError(409, 'This reduction can no longer be undone.')
    db.conversationReductionRollback(conv.id, a.id, b.grupo)
    db.register({
      workspaceId: conv.workspaceId,
      tipo: 'conversa.escopo.desfeito',
      atorTipo: 'person',
      atorId: p.id,
      resumo: `Undid the reduction of ${a.nome} in this conversation`,
      dados: { conversaId: conv.id, agenteId: a.id, grupo: b.grupo, voltouPara: r.anterior },
    })
    avisa(conv.workspaceId, { tipo: 'escopo', conversaId: conv.id, agenteId: a.id })
    return c.json({ escopo: escopoAgora(conv, a) })
  })

  w.patch('/conversations/:id', async (c) => {
    const conv = conversaVisivel(c, c.req.param('id'))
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
    exigeNoCanal(c, conv, 'gerenciar')
    if (b.nome && conv.tipo === 'channel') exigeNomeLivre(conv.workspaceId, b.nome, conv.id)
    if ((b.arquivada !== undefined || b.respostas) && conv.tipo !== 'channel')
      throw new RequestError(400, 'Only channels can be archived or have a reply mode.')
    if (b.respostas) {
      for (const id of Object.keys(b.respostas))
        if (db.agent(id)?.workspaceId !== conv.workspaceId)
          throw new RequestError(400, 'Agent that is not on this team.')
      b.respostas = Object.fromEntries(Object.entries(b.respostas).filter(([, m]) => m !== 'chamado'))
      db.register({
        workspaceId: conv.workspaceId,
        tipo: 'conversa.respostas',
        atorTipo: 'person',
        atorId: c.get('pessoa').id,
        resumo: `Changed how agents reply in #${conv.nome}`,
        dados: { conversaId: conv.id, antes: conv.respostas ?? {} },
      })
    }
    if (b.arquivada !== undefined && b.arquivada !== Boolean(conv.arquivada)) {
      db.register({
        workspaceId: conv.workspaceId,
        tipo: b.arquivada ? 'conversa.arquivada' : 'conversa.desarquivada',
        atorTipo: 'person',
        atorId: c.get('pessoa').id,
        resumo: `${b.arquivada ? 'Archived' : 'Unarchived'} the channel #${conv.nome}`,
        dados: { conversaId: conv.id },
      })
    }
    if (b.permissoes) {
      if (c.get('cargo') !== 'owner') {
        const membros = db.members(conv.workspaceId)
        const acima = (alvo: string) =>
          alvo === 'cargo:admin' ||
          alvo === 'cargo:dono' ||
          membros.some(
            (m) =>
              alvo === `pessoa:${m.id}` &&
              (m.cargo === 'owner' || (m.cargo === 'admin' && c.get('cargo') !== 'admin')),
          )
        const antes = conv.permissoes ?? []
        const mexeu = [...b.permissoes, ...antes].filter(
          (e) =>
            JSON.stringify(antes.find((x) => x.alvo === e.alvo)) !==
            JSON.stringify(b.permissoes?.find((x) => x.alvo === e.alvo)),
        )
        if (mexeu.some((e) => acima(e.alvo)))
          throw new RequestError(403, 'You can only change permissions for roles and people below you.')
      }
      db.register({
        workspaceId: conv.workspaceId,
        tipo: 'conversa.permissoes',
        atorTipo: 'person',
        atorId: c.get('pessoa').id,
        resumo: `Changed the permissions of #${conv.nome}`,
        dados: { conversaId: conv.id, antes: conv.permissoes ?? [] },
      })
    }
    const nova = db.updateConversation(conv.id, b)
    if (nova) avisa(conv.workspaceId, { tipo: 'conversa', conversa: nova })
    return c.json(nova)
  })

  w.delete('/conversations/:id', (c) => {
    const ws = c.get('workspace')
    const conv = conversaVisivel(c, c.req.param('id'))
    if (conv.tipo !== 'channel') throw new RequestError(400, 'Only channels can be deleted.')
    exigeNoCanal(c, conv, 'gerenciar')
    db.deleteConversation(conv.id)
    db.register({
      workspaceId: ws.id,
      tipo: 'conversa.apagada',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Deleted the channel #${conv.nome}`,
      dados: { conversaId: conv.id },
    })
    return c.json({ ok: true })
  })

  w.get('/messages/search', (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const q = (c.req.query('q') ?? '').slice(0, 200)
    const de = c.req.query('de') || undefined
    const em = c.req.query('em') || undefined
    const achados = db.messageSearch(ws.id, p.id, q, {
      ...(de ? { autorId: de } : {}),
      ...(em ? { conversaId: em } : {}),
    })
    return c.json(
      achados.map(({ mensagem: m, trecho }) => ({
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
    const nova = db.updateMessage(m.id, { texto: b.texto }) as typeof m
    avisa(ws.id, { tipo: 'mensagem-alterada', conversaId: m.conversaId, mensagem: nova })
    return c.json(nova)
  })

  const fechaEnquete = (m: Message) => {
    const i = m.partes.findIndex((x) => x.tipo === 'poll')
    const e = m.partes[i]
    if (e?.tipo !== 'poll' || e.fechada) return
    const partes = m.partes.map((x, j) => (j === i ? { ...e, fechada: true } : x))
    const nova = db.updateMessage(m.id, { partes }) as Message
    const conv = db.conversation(m.conversaId)
    if (!conv) return
    avisa(conv.workspaceId, { tipo: 'mensagem-alterada', conversaId: m.conversaId, mensagem: nova })
    const agente = m.autorTipo === 'agent' && m.autorId ? db.agent(m.autorId) : null
    if (!agente || agente.arquivado) return
    const { porOpcao, votantes } = countPoll(e)
    const nomeDe = (id: Id) => db.person(id)?.nome ?? 'someone'
    const linhas = e.opcoes.map(
      (o, k) =>
        `- ${o}: ${(porOpcao[k] ?? []).length}${(porOpcao[k] ?? []).length ? ` (${(porOpcao[k] ?? []).map(nomeDe).join(', ')})` : ''}`,
    )
    motor.receive({
      workspaceId: conv.workspaceId,
      agenteId: agente.id,
      tipo: 'message',
      chave: `enquete:${m.id}`,
      conversaId: m.conversaId,
      threadId: m.threadId,
      texto: `The poll "${e.pergunta}" closed with ${votantes} ${votantes === 1 ? 'vote' : 'votes'}:
${linhas.join('\n')}
Go ahead with what the group decided.`,
      titulo: `Resultado: ${e.pergunta}`.slice(0, 80),
    })
  }
  const conferePrazosDeEnquete = () => {
    const agora = Date.now()
    for (const m of db.messagesWithOpenPoll()) {
      const e = m.partes.find((x) => x.tipo === 'poll')
      if (e?.tipo === 'poll' && !e.fechada && e.fechaEm <= agora) fechaEnquete(m)
    }
  }
  conferePrazosDeEnquete()
  relogios.aCada(conferePrazosDeEnquete, 60_000)

  w.post('/messages/:id/reaction', async (c) => {
    const p = c.get('pessoa')
    const m = db.message(c.req.param('id'))
    if (!m) throw new RequestError(404, 'Message not found.')
    const conv = conversaVisivel(c, m.conversaId)
    if (conv.arquivada) throw new RequestError(409, 'This channel is archived. Unarchive it to react.')
    exigeNoCanal(c, conv, 'enviar')
    const b = await body(c, z.object({ emoji: z.enum(REACTION_EMOJIS), por: z.boolean().optional() }))
    db.toggleReaction(m.id, { tipo: 'person', id: p.id }, b.emoji, b.por)
    const nova = db.message(m.id) as Message
    avisa(conv.workspaceId, { tipo: 'mensagem-alterada', conversaId: m.conversaId, mensagem: nova })
    return c.json(nova)
  })

  w.post('/messages/:id/vote', async (c) => {
    const p = c.get('pessoa')
    const m = db.message(c.req.param('id'))
    if (!m) throw new RequestError(404, 'Message not found.')
    const conv = conversaVisivel(c, m.conversaId)
    const i = m.partes.findIndex((x) => x.tipo === 'poll')
    const e = m.partes[i]
    if (e?.tipo !== 'poll') throw new RequestError(404, 'This message has no poll.')
    if (e.fechada || e.fechaEm <= Date.now()) throw new RequestError(409, 'The poll has already closed.')
    if (!db.participants(conv.id).some((x) => x.tipo === 'person' && x.id === p.id))
      throw new RequestError(403, 'Only people in the conversation can vote.')
    const b = await body(c, z.object({ opcoes: z.array(z.number().int().min(0)).max(8) }))
    const escolhas = [...new Set(b.opcoes)].filter((k) => k < e.opcoes.length).sort((x, y) => x - y)
    if (!e.multipla && escolhas.length > 1) throw new RequestError(400, 'This poll accepts only one option.')
    const votos = { ...e.votos }
    if (escolhas.length) votos[p.id] = escolhas
    else delete votos[p.id]
    const partes = m.partes.map((x, j) => (j === i ? { ...e, votos } : x))
    const nova = db.updateMessage(m.id, { partes }) as Message
    avisa(conv.workspaceId, { tipo: 'mensagem-alterada', conversaId: m.conversaId, mensagem: nova })
    const pessoas = db.participants(conv.id).filter((x) => x.tipo === 'person').length
    if (pessoas > 0 && Object.keys(votos).length >= pessoas) fechaEnquete(nova)
    return c.json(db.message(m.id))
  })

  w.post('/messages/:id/choice', async (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const m = db.message(c.req.param('id'))
    if (!m) throw new RequestError(404, 'Message not found.')
    const conv = conversaVisivel(c, m.conversaId)
    const i = m.partes.findIndex((x) => x.tipo === 'choices')
    const cartao = m.partes[i]
    if (m.autorTipo !== 'agent' || !cartao || cartao.tipo !== 'choices')
      throw new RequestError(404, 'This message has no options.')
    const b = await body(c, z.object({ opcao: z.number().int().min(0) }))
    const opcao = cartao.opcoes[b.opcao]
    if (opcao === undefined) throw new RequestError(400, 'Invalid option.')
    if (cartao.resposta) throw new RequestError(409, 'Someone has already answered.')
    const antes = m.partes
    const partes = antes.map((x, j) =>
      j === i ? { ...cartao, resposta: { pessoaId: p.id, opcao: b.opcao, em: Date.now() } } : x,
    )
    db.updateMessage(m.id, { partes })
    const agente = m.autorId ? db.agent(m.autorId) : null
    const chama = conv.tipo === 'channel' && agente ? `@${agente.nome} ` : ''
    const texto = `> ${cartao.pergunta.replace(/\n+/g, ' ')}\n${chama}${opcao}`
    const h = new Headers(c.req.raw.headers)
    h.set('content-type', 'application/json')
    h.delete('content-length')
    const r = await app.request(`/api/w/${ws.id}/conversations/${conv.id}/messages`, {
      method: 'POST',
      headers: h,
      body: JSON.stringify({ texto, threadId: m.threadId }),
    })
    if (!r.ok) {
      db.updateMessage(m.id, { partes: antes })
      return new Response(r.body, { status: r.status, headers: r.headers })
    }
    const nova = db.message(m.id) as typeof m
    avisa(ws.id, { tipo: 'mensagem-alterada', conversaId: m.conversaId, mensagem: nova })
    return c.json({ mensagem: nova, resposta: await r.json() })
  })

  w.post('/conversations/:id/redo', async (c) => {
    const ws = c.get('workspace')
    const conv = conversaVisivel(c, c.req.param('id'))
    const b = await body(c, z.object({ threadId: z.string().nullable().default(null) }))
    const msgs = db.messages(conv.id, b.threadId ? { threadId: b.threadId } : { limite: 50 })
    const pedido = [...msgs].reverse().find((m) => m.autorTipo === 'person')
    if (!pedido) throw new RequestError(400, 'There is no request to redo.')
    const agenteId =
      conv.agenteId ??
      [...msgs].reverse().find((m) => m.autorTipo === 'agent' && m.criadoEm > pedido.criadoEm)?.autorId
    const a = agenteId ? db.agent(agenteId) : null
    if (!a || a.arquivado) throw new RequestError(400, 'No agent to redo.')
    const e = db.createRun({
      workspaceId: ws.id,
      agenteId: a.id,
      conversaId: conv.id,
      threadId: b.threadId,
      pessoaId: c.get('pessoa').id,
      pedido: `${pedido.texto}

(Do it again: the previous answer was not good enough.)`,
      titulo: pedido.texto.slice(0, 80),
    })
    motor.enqueue(e)
    return c.json(e, 201)
  })

  w.post('/conversations/:id/participants', async (c) => {
    const conv = conversaVisivel(c, c.req.param('id'))
    const b = await body(
      c,
      z.object({
        tipo: listAcceptingOld('participants.type', ['person', 'agent']),
        id: z.string(),
        remover: z.boolean().default(false),
      }),
    )
    if (b.remover) db.removeParticipant(conv.id, b)
    else db.addParticipant(conv.id, b)
    avisa(conv.workspaceId, { tipo: 'conversa', conversa: conv })
    return c.json(db.participants(conv.id))
  })

  w.get('/conversations/:id/messages', (c) => {
    const conv = conversaVisivel(c, c.req.param('id'))
    const thread = c.req.query('thread')
    const antes = c.req.query('antes')
    return c.json(
      db.messages(conv.id, {
        ...(thread ? { threadId: thread } : {}),
        ...(antes ? { antes: Number(antes) } : {}),
      }),
    )
  })

  w.get('/conversations/:id/export', (c) => {
    const ws = c.get('workspace')
    const conv = conversaVisivel(c, c.req.param('id'))
    const thread = c.req.query('thread') || null
    let ms: Message[]
    if (thread) {
      const raiz = db.message(thread)
      if (!raiz || raiz.conversaId !== conv.id) throw new RequestError(404, 'Thread not found.')
      ms = db.messages(conv.id, { threadId: thread })
    } else {
      ms = []
      let antes: number | undefined
      while (ms.length < 10_000) {
        const pagina = db.messages(conv.id, { ...(antes ? { antes } : {}), limite: 500 })
        ms = [...pagina, ...ms]
        if (pagina.length < 500) break
        antes = pagina[0]?.criadoEm
      }
    }
    const nomes = new Map<string, string>()
    const autor = (m: Message) => {
      const k = `${m.autorTipo}:${m.autorId}`
      if (!nomes.has(k))
        nomes.set(
          k,
          (m.autorTipo === 'person' && m.autorId && db.person(m.autorId)?.nome) ||
            (m.autorTipo === 'agent' && m.autorId && db.agent(m.autorId)?.nome) ||
            (m.autorTipo === 'integration' && m.autorId && db.integration(m.autorId)?.nome) ||
            (m.autorTipo === 'system' ? 'broto' : 'someone'),
        )
      return nomes.get(k) as string
    }
    const agente = conv.agenteId ? db.agent(conv.agenteId) : null
    const nomeConv =
      conv.tipo === 'channel'
        ? `#${conv.nome}`
        : agente
          ? `Conversa com ${agente.nome}`
          : conv.nome || 'Conversa'
    const md = markdownConversation({
      titulo: thread ? `Thread em ${nomeConv}` : nomeConv,
      onde: ws.nome,
      fuso: ws.ajustes.fuso,
      exportadaEm: Date.now(),
      mensagens: ms.map((m) => ({ autor: autor(m), mensagem: m })),
    })
    db.register({
      workspaceId: ws.id,
      tipo: 'conversa.exportada',
      atorTipo: 'person',
      atorId: c.get('pessoa').id,
      resumo: `Exported ${thread ? 'a thread of ' : ''}${nomeConv} as Markdown`,
      dados: { conversaId: conv.id, ...(thread ? { threadId: thread } : {}), mensagens: ms.length },
    })
    const arquivo = `${
      nomeConv
        .replace(/^#/, '')
        .replace(/[^\p{L}\p{N}._ -]+/gu, '')
        .trim()
        .slice(0, 60) || 'conversa'
    }.md`
    return new Response(md, {
      headers: {
        'content-type': 'text/markdown; charset=utf-8',
        'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(arquivo)}`,
        'x-content-type-options': 'nosniff',
        'cache-control': 'no-store',
      },
    })
  })

  w.post('/conversations/:id/read', (c) => {
    const conv = conversaVisivel(c, c.req.param('id'))
    db.readMark(conv.id, c.get('pessoa').id)
    return c.json({ ok: true })
  })

  w.post('/conversations/:id/attachments', async (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const conv = conversaVisivel(c, c.req.param('id'))
    if (conv.arquivada) throw new RequestError(409, 'This channel is archived. Unarchive it to write.')
    exigeNoCanal(c, conv, 'enviar')
    const tipo = (c.req.header('content-type') ?? '').split(';')[0]?.trim().toLowerCase()
    if (tipo !== 'application/octet-stream')
      throw new RequestError(415, 'Send the file as application/octet-stream.')
    const nomeArq = attachmentName(decodeURIComponent(c.req.header('x-nome') ?? ''))
    if (!nomeArq) throw new RequestError(400, 'The file name is missing.')
    const dados = new Uint8Array(await c.req.arrayBuffer())
    if (!dados.length) throw new RequestError(400, 'Empty file.')
    const mime = attachmentType(c.req.header('x-tipo') ?? '', nomeArq)
    const a = db.createAttachment({
      workspaceId: ws.id,
      conversaId: conv.id,
      pessoaId: p.id,
      nome: nomeArq,
      mime,
      tamanho: dados.length,
    })
    const alvo = caminhoDoAnexo(cfg.DATA_DIR, ws.id, a.id)
    await mkdir(join(alvo, '..'), { recursive: true })
    await writeFile(alvo, dados, { mode: 0o600 })
    return c.json(a)
  })

  w.get('/attachments/:id', async (c) => {
    const ws = c.get('workspace')
    const a = db.attachment(c.req.param('id'))
    if (!a || a.workspaceId !== ws.id) throw new RequestError(404, 'Attachment not found.')
    conversaVisivel(c, a.conversaId)
    const dados = await readFile(caminhoDoAnexo(cfg.DATA_DIR, ws.id, a.id)).catch(() => null)
    if (!dados) throw new RequestError(404, 'Attachment not found.')
    const imagem = /^image\/(png|jpeg|webp|gif)$/.test(a.mime)
    return new Response(dados, {
      headers: {
        'content-type': imagem ? a.mime : 'application/octet-stream',
        'content-disposition': `${imagem ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(a.nome)}`,
        'x-content-type-options': 'nosniff',
        'content-security-policy': "default-src 'none'; sandbox",
        'cache-control': 'private, max-age=86400',
      },
    })
  })
}
