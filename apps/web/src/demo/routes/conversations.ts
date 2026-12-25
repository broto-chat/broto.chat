import {
  type Access,
  type Agent,
  type Conversation,
  type ConversationReductions,
  conversationScope,
  type Message,
  mentionedAgents,
  type Participant,
  type ScheduledMessage,
  UNDO_SCOPE_MS,
} from '@broto/types'
import {
  addParticipant,
  agent,
  conversationForList,
  createConversation,
  createMessage,
  createRun,
  register,
  summaryOf,
} from '../criadores'
import { enqueue } from '../run'
import { ensure, type RequestRecord, type ResponseRecord } from '../server'
import {
  agents,
  conversations,
  eu,
  messages,
  notify,
  now,
  participants,
  people,
  RequestError,
  scheduled,
  skills,
  ws,
} from '../state'

const withResponses = (m: Message): Message => ({
  ...m,
  respostas: messages.filter((r) => r.threadId === m.id).length,
})

function sendMessage(conversation: (typeof conversations)[number], text: string, threadId: string | null) {
  if (!text.trim()) throw new RequestError(400, 'Write something.')
  const m = createMessage({
    conversaId: conversation.id,
    threadId,
    autorTipo: 'person',
    autorId: eu.id,
    texto: text.trim(),
  })
  conversation.lidaEm = now()
  notify({ tipo: 'mensagem', conversaId: conversation.id, mensagem: m })
  const targets = new Map<string, Agent>()
  if (conversation.tipo === 'direct' && conversation.agenteId) {
    const a = agent(conversation.agenteId)
    if (a && !a.arquivado) targets.set(a.id, a)
  }
  for (const a of mentionedAgents(
    text,
    agents.filter((x) => !x.arquivado),
  )) {
    targets.set(a.id, a)
    addParticipant(conversation.id, { tipo: 'agent', id: a.id })
    notify({ tipo: 'conversa', conversa: conversationForList(conversation) })
  }
  let request = text
  let title: string | undefined
  const bar = text.trim().match(/^\/([a-z0-9-]+)\b\s*([\s\S]*)$/)
  const h = bar ? skills.find((x) => x.nome === bar[1] && x.estado !== 'proposed') : undefined
  if (h) {
    h.usos++
    notify({ tipo: 'habilidade', habilidade: h })
    request = `Skill /${h.nome}: ${h.titulo}${bar?.[2] ? ` · ${bar[2]}` : ''}`
    title = h.titulo
  }
  for (const a of targets.values()) {
    const e = createRun({
      agenteId: a.id,
      conversaId: conversation.id,
      threadId,
      pessoaId: eu.id,
      pedido: request,
      ...(title ? { titulo: title } : {}),
    })
    notify({ tipo: 'execucao', execucao: e })
    enqueue(e)
  }
  return m
}

const reductions = new Map<string, ConversationReductions>()

function scopeRoutes(conversationId: string, p: RequestRecord): ResponseRecord {
  const agentId = String(p.busca.get('agente') ?? p.corpo.agenteId ?? '')
  const a = ensure(agent(agentId), 'The agent is not in this conversation.')
  const slot = `${conversationId}/${a.id}`
  const own = { ...(reductions.get(slot) ?? {}) }
  const scope = () =>
    conversationScope(
      a,
      ws.ajustes.principalId ?? null,
      reductions.get(slot) ?? {},
      !(a.maquinaId ?? ws.ajustes.maquinaPadraoId),
    )
  if (p.metodo === 'GET') return [200, [{ agenteId: a.id, escopo: scope() }]]
  const group = String(p.corpo.grupo)
  if (p.partes[5] === 'reduzir') own[group] = p.corpo.acesso as Access
  else delete own[group]
  reductions.set(slot, own)
  notify({ tipo: 'escopo', conversaId: conversationId, agenteId: a.id })
  return [200, { escopo: scope(), desfazerAte: Date.now() + UNDO_SCOPE_MS }]
}

export function conversationsRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2, r3, r4] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'conversas': {
      if (!r3) {
        if (m === 'POST') {
          const nome = String(b.nome ?? '')
            .trim()
            .replace(/^#/, '')
            .toLowerCase()
            .replace(/\s+/g, '-')
          if (!nome) throw new RequestError(400, 'Give the channel a name.')
          const parts: Participant[] = [
            ...people.map((x) => ({ tipo: 'person' as const, id: x.id })),
            ...((b.agentes as string[] | undefined) ?? [])
              .filter((id) => agent(id))
              .map((id) => ({ tipo: 'agent' as const, id })),
          ]
          const c = createConversation('channel', nome, parts, { descricao: String(b.descricao ?? '') })
          const list = conversationForList(c)
          notify({ tipo: 'conversa', conversa: list })
          return [201, list]
        }
        break
      }
      const conversation = ensure(
        conversations.find((c) => c.id === r3),
        'Conversation not found.',
      )
      if (r4 === 'refazer') {
        const list = messages
          .filter((x) => x.conversaId === conversation.id)
          .sort((x, y) => x.criadoEm - y.criadoEm)
        const request = [...list].reverse().find((x) => x.autorTipo === 'person')
        if (!request) throw new RequestError(400, 'There is no request to redo.')
        const who =
          conversation.agenteId ??
          [...list].reverse().find((x) => x.autorTipo === 'agent' && x.criadoEm > request.criadoEm)?.autorId
        const a = ensure(who ? agent(who) : null, 'No agent to redo it.')
        const e = createRun({
          agenteId: a.id,
          conversaId: conversation.id,
          threadId: (b.threadId as string | null) ?? null,
          pedido: request.texto,
          titulo: summaryOf(request.texto),
        })
        notify({ tipo: 'execucao', execucao: e })
        enqueue(e)
        return [201, e]
      }
      if (!r4) {
        if (m === 'DELETE') {
          if (conversation.tipo !== 'channel') throw new RequestError(400, 'Only channels can be deleted.')
          conversations.splice(conversations.indexOf(conversation), 1)
          register('conversa.apagada', `Deleted the channel #${conversation.nome}`, {
            tipo: 'person',
            id: eu.id,
          })
          return [200, { ok: true }]
        }
        if (m === 'PATCH') {
          if (typeof b.nome === 'string') conversation.nome = b.nome
          if (typeof b.descricao === 'string') conversation.descricao = b.descricao
          if (Array.isArray(b.permissoes)) {
            conversation.permissoes = b.permissoes as Conversation['permissoes']
            register('conversa.permissoes', `Changed the permissions of #${conversation.nome}`, {
              tipo: 'person',
              id: eu.id,
            })
          }
          notify({ tipo: 'conversa', conversa: conversationForList(conversation) })
          return [200, conversationForList(conversation)]
        }
        return [
          200,
          {
            conversa: conversationForList(conversation),
            participantes: participants.get(conversation.id) ?? [],
          },
        ]
      }
      if (r4 === 'participantes') {
        const target = { tipo: b.tipo as Participant['tipo'], id: String(b.id) }
        if (b.remover)
          participants.set(
            conversation.id,
            (participants.get(conversation.id) ?? []).filter(
              (x) => !(x.tipo === target.tipo && x.id === target.id),
            ),
          )
        else addParticipant(conversation.id, target)
        notify({ tipo: 'conversa', conversa: conversationForList(conversation) })
        return [200, participants.get(conversation.id) ?? []]
      }
      if (r4 === 'agendadas' && m === 'POST') {
        const conversation = ensure(conversations.find((x) => x.id === r3))
        const when = Number(b.quando)
        if (!(when > Date.now() + 60_000))
          throw new RequestError(400, 'Pick a time at least 1 minute from now.')
        const a: ScheduledMessage = {
          id: `ag${scheduled.length + 1}`,
          workspaceId: ws.id,
          conversaId: conversation.id,
          threadId: (b.threadId as string | null) ?? null,
          pessoaId: eu.id,
          texto: String(b.texto ?? ''),
          quando: when,
          estado: 'scheduled',
          motivo: null,
          mensagemId: null,
          criadoEm: Date.now(),
          enviadaEm: null,
        }
        scheduled.push(a)
        notify({ tipo: 'agendada', agendada: a })
        return [201, { ...a, onde: conversation.nome }]
      }
      if (r4 === 'escopo') return scopeRoutes(conversation.id, p)
      if (r4 === 'lida') {
        conversation.lidaEm = now()
        return [200, { ok: true }]
      }
      if (r4 === 'mensagens') {
        if (m === 'POST')
          return [
            201,
            sendMessage(conversation, String(b.texto ?? ''), (b.threadId as string | null) ?? null),
          ]
        const thread = p.busca.get('thread')
        const list = thread
          ? messages.filter(
              (x) => x.conversaId === conversation.id && (x.threadId === thread || x.id === thread),
            )
          : messages.filter((x) => x.conversaId === conversation.id && !x.threadId).map(withResponses)
        return [200, list.sort((x, y) => x.criadoEm - y.criadoEm).slice(-100)]
      }
      break
    }
  }
  return undefined
}
