import { readFile } from 'node:fs/promises'
import { caminhoDoAnexo, linhaDeAnexos } from '@broto/engine'
import {
  type Agent,
  type Conversation,
  type Id,
  mentionedAgents,
  type ScheduledMessage,
  textMarked,
  whoReplyWithoutMark,
} from '@broto/types'
import { z } from 'zod'
import type { Fields } from '../failure'
import type { RouteContext } from '../http/context'
import { personLanguage, translateInLanguage } from '../http/language'
import { body, RequestError, type Vars, type WithWho } from '../http/request'

export function messagesRoutes({
  w,
  cfg,
  db,
  log,
  avisa,
  motor,
  voz: wsVoice,
  relogios,
  travaDeDisco,
  exigeNoCanal,
  exigeFalar,
  podeAcordar,
  conversaVisivel,
}: RouteContext) {
  const sendMessage = async (
    c: WithWho,
    conversation: Conversation,
    b: {
      texto: string
      threadId: string | null
      onde?: 'conversa' | 'notch' | undefined
      anexos: string[]
      voz?: { anexo: string; duracaoMs: number; transcricao?: string | undefined } | undefined
      aoGravar?: ((messageId: Id) => void) | undefined
    },
  ) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const attachments = [...new Set(b.anexos)].map((id) => {
      const a = db.attachment(id)
      if (!a || a.conversaId !== conversation.id || a.pessoaId !== p.id || a.mensagemId)
        throw new RequestError(400, 'Attachment invalid or already sent.')
      return a
    })
    if (!b.texto && !attachments.length) throw new RequestError(400, 'Write something or attach a file.')
    if (b.threadId && db.message(b.threadId)?.conversaId !== conversation.id)
      throw new RequestError(400, 'Thread from another conversation.')
    if (conversation.arquivada)
      throw new RequestError(409, 'This channel is archived. Unarchive it to write.')
    exigeNoCanal(c, conversation, 'enviar')
    let text = b.texto
    let voice: { anexo: Id; duracaoMs: number; transcrita: boolean } | null = null
    if (b.voz) {
      const audio = attachments.find((a) => a.id === b.voz?.anexo)
      if (!audio?.mime.startsWith('audio/'))
        throw new RequestError(400, 'The voice message audio was not received.')
      let spoken: string | null = b.voz.transcricao?.trim() || null
      if (!spoken) {
        const data = await readFile(caminhoDoAnexo(cfg.DATA_DIR, ws.id, audio.id)).catch(() => null)
        if (data)
          spoken = await wsVoice.transcreve(ws, new Uint8Array(data), audio.mime).catch((e) => {
            log.warn('transcription failed', { erro: String(e) })
            return null
          })
      }
      if (spoken) text = text ? `${text}\n\n${spoken}` : spoken
      voice = { anexo: audio.id, duracaoMs: b.voz.duracaoMs, transcrita: Boolean(spoken) }
    }
    const team = db.agents(ws.id).filter((a) => !a.arquivado)
    const called = mentionedAgents(text, team)
    if (called.length) exigeNoCanal(c, conversation, 'chamar')
    if (conversation.tipo === 'direct' && conversation.agenteId) {
      const a = db.agent(conversation.agenteId)
      if (a) exigeFalar(c, a)
    }
    for (const a of called) exigeFalar(c, a)
    const m = db.createMessage({
      conversaId: conversation.id,
      threadId: b.threadId,
      autorTipo: 'person',
      autorId: p.id,
      texto: text,
      ...(attachments.length
        ? {
            partes: attachments.map((a) => ({
              tipo: 'attachment' as const,
              id: a.id,
              nome: a.nome,
              mime: a.mime,
              tamanho: a.tamanho,
              ...(voice?.anexo === a.id
                ? { voz: { duracaoMs: voice.duracaoMs, transcrita: voice.transcrita } }
                : {}),
            })),
          }
        : {}),
    })
    if (attachments.length)
      db.useAttachments(
        attachments.map((a) => a.id),
        m.id,
      )
    b.aoGravar?.(m.id)
    db.readMark(conversation.id, p.id)
    avisa(ws.id, { tipo: 'mensagem', conversaId: conversation.id, mensagem: m })
    if (b.onde === 'notch')
      db.register({
        workspaceId: ws.id,
        tipo: 'conversa.mensagem_do_notch',
        atorTipo: 'person',
        atorId: p.id,
        resumo: 'Wrote from the notch',
        dados: { conversaId: conversation.id, mensagemId: m.id, onde: 'notch' },
      })

    let request = [text, linhaDeAnexos(m.partes)].filter(Boolean).join('\n\n')
    const bar = text.match(/^\/([a-z0-9-]+)\b\s*([\s\S]*)$/)
    if (bar) {
      const h = db.skillByName(ws.id, bar[1] ?? '')
      if (h) {
        db.useSkill(h.id)
        request = `Siga a habilidade /${h.nome} (${h.titulo}):\n${h.instrucao}${bar[2] ? `\n\nDetalhes: ${bar[2]}` : ''}`
      }
    }

    const targets = new Map<Id, Agent>()
    if (conversation.tipo === 'direct' && conversation.agenteId) {
      const a = db.agent(conversation.agenteId)
      if (a && !a.arquivado) targets.set(a.id, a)
    }
    let joined = false
    for (const a of called) {
      targets.set(a.id, a)
      if (db.addParticipant(conversation.id, { tipo: 'agent', id: a.id })) joined = true
    }
    if (joined) avisa(ws.id, { tipo: 'conversa', conversa: conversation })
    if (conversation.tipo === 'channel') {
      const modes = conversation.respostas ?? {}
      const fromChannel = db
        .participants(conversation.id)
        .filter((x) => x.tipo === 'agent')
        .map((x) => db.agent(x.id))
        .filter((a): a is Agent => !!a && !a.arquivado && a.workspaceId === ws.id && modes[a.id] !== 'nunca')
      for (const id of textMarked(text, fromChannel, team)) {
        const a = fromChannel.find((x) => x.id === id)
        if (a) targets.set(a.id, a)
      }
      const calledSomeone = targets.size > 0
      for (const [id, mode] of Object.entries(modes)) {
        if (mode === 'nunca') targets.delete(id)
        else if (mode === 'sempre' && !calledSomeone && !targets.has(id)) {
          const a = db.agent(id)
          if (a && !a.arquivado && a.workspaceId === ws.id) targets.set(a.id, a)
        }
      }
      if (!targets.size) {
        const who = whoReplyWithoutMark({
          agora: Date.now(),
          agentesDoCanal: fromChannel.map((a) => a.id),
          thread: b.threadId
            ? db.messages(conversation.id, { threadId: b.threadId }).filter((x) => x.id !== m.id)
            : [],
          canal: db.messages(conversation.id, { limite: 40 }).filter((x) => x.id !== m.id),
        })
        const a = who ? fromChannel.find((x) => x.id === who) : null
        if (a) targets.set(a.id, a)
      }
    }
    for (const a of targets.values()) {
      if (!podeAcordar(c, conversation, a)) continue
      motor.receive({
        workspaceId: ws.id,
        agenteId: a.id,
        tipo: 'message',
        chave: `mensagem:${m.id}:${a.id}`,
        conversaId: conversation.id,
        threadId: b.threadId,
        pessoaId: p.id,
        texto: request,
        titulo: (text || 'Voice message').slice(0, 80),
      })
    }
    return m
  }

  w.post('/conversations/:id/messages', async (c) => {
    const conversation = conversaVisivel(c, c.req.param('id'))
    const b = await body(
      c,
      z.object({
        texto: z.string().trim().max(20_000).default(''),
        threadId: z.string().nullable().default(null),
        onde: z.enum(['conversa', 'notch']).optional(),
        anexos: z.array(z.string().min(1).max(40)).max(10).default([]),
        voz: z
          .object({
            anexo: z.string().min(1).max(40),
            duracaoMs: z.number().int().min(0).max(900_000),
            transcricao: z.string().trim().max(20_000).optional(),
          })
          .optional(),
      }),
    )
    return c.json(await sendMessage(c, conversation, b), 201)
  })

  const MAX_SCHEDULED = 100
  const withConversation = (a: ScheduledMessage) => {
    const conversation = db.conversation(a.conversaId)
    const agent = conversation?.agenteId ? db.agent(conversation.agenteId) : null
    return {
      ...a,
      onde: !conversation
        ? 'conversa apagada'
        : conversation.tipo === 'channel'
          ? `#${conversation.nome}`
          : agent
            ? agent.nome
            : conversation.nome,
    }
  }

  w.post('/conversations/:id/scheduled', async (c) => {
    const ws = c.get('workspace')
    const p = c.get('pessoa')
    const conversation = conversaVisivel(c, c.req.param('id'))
    const b = await body(
      c,
      z.object({
        texto: z.string().trim().min(1).max(20_000),
        threadId: z.string().nullable().default(null),
        quando: z.number().int(),
      }),
    )
    const now = Date.now()
    if (b.quando < now + 60_000) throw new RequestError(400, 'Pick a time at least 1 minute from now.')
    if (b.quando > now + 365 * 86_400_000) throw new RequestError(400, 'The time is more than a year away.')
    if (b.threadId && db.message(b.threadId)?.conversaId !== conversation.id)
      throw new RequestError(400, 'Thread from another conversation.')
    if (conversation.arquivada)
      throw new RequestError(409, 'This channel is archived. Unarchive it to write.')
    exigeNoCanal(c, conversation, 'enviar')
    if (db.scheduledOf(ws.id, p.id).filter((x) => x.estado === 'scheduled').length >= MAX_SCHEDULED)
      throw new RequestError(409, 'You already have {max} scheduled messages. Cancel one first.', {
        max: MAX_SCHEDULED,
      })
    const a = db.createScheduled({
      workspaceId: ws.id,
      conversaId: conversation.id,
      threadId: b.threadId,
      pessoaId: p.id,
      texto: b.texto,
      quando: b.quando,
    })
    avisa(ws.id, { tipo: 'agendada', agendada: a })
    return c.json(withConversation(a), 201)
  })

  w.get('/scheduled', (c) =>
    c.json(db.scheduledOf(c.get('workspace').id, c.get('pessoa').id).map(withConversation)),
  )

  w.delete('/scheduled/:id', (c) => {
    const ws = c.get('workspace')
    const a = db.scheduled(c.req.param('id'))
    if (!a || a.workspaceId !== ws.id || a.pessoaId !== c.get('pessoa').id)
      throw new RequestError(404, 'Scheduled message not found.')
    if (
      !db.changeScheduled(a.id, 'scheduled', { estado: 'canceled' }) &&
      !db.changeScheduled(a.id, 'failed', { estado: 'canceled' })
    )
      throw new RequestError(409, 'That message has already been sent or canceled.')
    const fresh = db.scheduled(a.id) as ScheduledMessage
    avisa(ws.id, { tipo: 'agendada', agendada: fresh })
    return c.json(withConversation(fresh))
  })

  w.post('/scheduled/:id/restore', (c) => {
    const ws = c.get('workspace')
    const a = db.scheduled(c.req.param('id'))
    if (!a || a.workspaceId !== ws.id || a.pessoaId !== c.get('pessoa').id)
      throw new RequestError(404, 'Scheduled message not found.')
    if (!db.changeScheduled(a.id, 'canceled', { estado: a.motivo ? 'failed' : 'scheduled' }))
      throw new RequestError(409, 'Only a canceled message can be restored.')
    const fresh = db.scheduled(a.id) as ScheduledMessage
    avisa(ws.id, { tipo: 'agendada', agendada: fresh })
    return c.json(withConversation(fresh))
  })

  w.post('/scheduled/:id/retry', (c) => {
    const ws = c.get('workspace')
    const a = db.scheduled(c.req.param('id'))
    if (!a || a.workspaceId !== ws.id || a.pessoaId !== c.get('pessoa').id)
      throw new RequestError(404, 'Scheduled message not found.')
    if (
      !db.changeScheduled(a.id, 'failed', { estado: 'scheduled', motivo: null, quando: Date.now() + 60_000 })
    )
      throw new RequestError(409, 'Only a message that was not sent can be retried.')
    const fresh = db.scheduled(a.id) as ScheduledMessage
    avisa(ws.id, { tipo: 'agendada', agendada: fresh })
    return c.json(withConversation(fresh))
  })

  const sendScheduled = async () => {
    if (travaDeDisco.travado) return
    for (const a of db.scheduledExpired(Date.now())) {
      if (!db.changeScheduled(a.id, 'scheduled', { estado: 'sent', enviadaEm: Date.now() })) continue
      const failure = (key: string, parameters?: Fields) => {
        const reason = translateInLanguage(personLanguage(db.person(a.pessoaId)), key, parameters)
        if (!db.scheduled(a.id)?.mensagemId)
          db.changeScheduled(a.id, 'sent', { estado: 'failed', motivo: reason.slice(0, 300) })
        const current = db.scheduled(a.id)
        if (current) avisa(a.workspaceId, { tipo: 'agendada', agendada: current })
      }
      const ws = db.workspace(a.workspaceId)
      const person = db.person(a.pessoaId)
      const role = ws && person ? db.role(ws.id, person.id) : null
      if (!ws || !person || !role) {
        failure('You are no longer in this workspace.')
        continue
      }
      const who: WithWho = {
        get: ((k: keyof Vars) => ({ workspace: ws, pessoa: person, cargo: role })[k]) as WithWho['get'],
      }
      try {
        const conversation = conversaVisivel(who, a.conversaId)
        if (conversation.arquivada) throw new RequestError(409, 'The channel was archived.')
        await sendMessage(who, conversation, {
          texto: a.texto,
          threadId: a.threadId,
          anexos: [],
          aoGravar: (messageId) => db.changeScheduled(a.id, 'sent', { mensagemId: messageId }),
        })
        const current = db.scheduled(a.id)
        if (current) avisa(ws.id, { tipo: 'agendada', agendada: current })
      } catch (error) {
        if (error instanceof RequestError) failure(error.chave, error.parametros)
        else failure('Could not send.')
      }
    }
  }
  relogios.aCada(() => void sendScheduled(), 20_000)

  return { enviaAgendadas: sendScheduled }
}
