import {
  dateTimeInTimezone,
  type Id,
  keyDepth,
  MAX_CHAIN,
  REACTION_EMOJIS,
  redact,
  textMarked,
} from '@broto/types'
import { obj, onceKey, str, type Tool, text, timezoneOf } from './common'

export function nowLine(t: string): string | null {
  const line = t
    .replace(/\s+/g, ' ')
    .replace(/@(?=[\p{L}\d_-])/gu, '')
    .trim()
  if (!line) return null
  if (redact(line) !== line) return null
  return line.length > 200 ? `${line.slice(0, 199).trimEnd()}…` : line
}

const saidNow = new Set<Id>()

const MAX_UTTERANCES = 5

function placeAgentOf(ctx: Parameters<Tool['executa']>[0], target: string) {
  const ws = ctx.agente.workspaceId
  const name = target.replace(/^[#@]/, '').trim().toLowerCase()
  const agent = ctx.db.agents(ws).find((a) => !a.arquivado && a.nome.toLowerCase() === name)
  if (!agent) return null
  const channel =
    target.startsWith('#') && ctx.db.channels(ws).some((c) => !c.arquivada && c.nome.toLowerCase() === name)
  const person = !target.startsWith('#') && ctx.db.members(ws).some((m) => m.nome.toLowerCase() === name)
  return channel || person ? null : agent
}

export const CONVERSATIONS_ORDER = 7

export const conversationsTools: Tool[] = [
  {
    nome: 'buscar_na_conversa',
    grupo: 'conversas',
    nivel: 'read',
    categoria: 'conhecimento',
    descricao:
      'Searches this conversation for old messages containing the given words: what someone said, decided or asked before.',
    parametros: obj({ palavras: str('words the message must contain') }, ['palavras']),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.conversa.buscar', { palavras: text(a.palavras) }),
    async executa(ctx, a) {
      if (!ctx.execucao.conversaId) return 'This work is not in a conversation.'
      const found = ctx.db.conversationSearch(ctx.execucao.conversaId, text(a.palavras))
      if (!found.length) return 'No message with these words in this conversation.'
      const name = (type: string, id: Id | null) =>
        (id && (type === 'agent' ? ctx.db.agent(id)?.nome : ctx.db.person(id)?.nome)) || '?'
      return found
        .map(
          (m) =>
            `${dateTimeInTimezone(m.criadoEm, timezoneOf(ctx))} - ${name(m.autorTipo, m.autorId)}: ${m.texto.slice(0, 600)}`,
        )
        .join('\n')
    },
  },
  {
    nome: 'chamar_agente',
    grupo: 'conversas',
    nivel: 'write',
    categoria: 'agentes',
    descricao:
      'Asks another team agent to do work. By default you wait for their answer and carry on from here with it. ' +
      'They do not see what you saw: state the goal, put in context the data, decisions and constraints that matter, ' +
      'give the format of the answer and what is outside their work. Size it right: what you can solve in a few steps, ' +
      'do yourself; one subject, one agent; independent parts, several agents called in the same turn. ' +
      'Long result: ask them to deliver a file and return only the summary and the name. ' +
      'Use esperar=false only for notices that need no reply.',
    parametros: obj(
      {
        agente: str('agent name'),
        pedido: str('what they should do and what you expect to get back'),
        contexto: str('what they need to know to do it without asking'),
        formato: str(
          'how the answer should come back (e.g. list of 5 items with a link; table; yes/no and why)',
        ),
        limites: str('what they must not do or how far to go (e.g. read only, send nothing outside)'),
        esperar: { type: 'boolean', description: 'wait for the answer to continue (default: yes)' },
        onde: str(
          'channel where they work and answer, like "#tasks"; use it when the team agreed the subject lives in a channel. Without this, in this conversation',
        ),
        prazo_minutos: { type: 'number', description: 'how long to wait before giving up (default 30)' },
      },
      ['agente', 'pedido'],
    ),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.conversa.perguntarA', { agente: text(a.agente) }),
    async executa(ctx, a) {
      if (!ctx.delega) throw new Error('cannot call another agent from here')
      return ctx.delega({
        agente: text(a.agente),
        pedido: text(a.pedido),
        contexto: text(a.contexto),
        formato: text(a.formato),
        limites: text(a.limites),
        esperar: a.esperar !== false,
        prazoMin: typeof a.prazo_minutos === 'number' ? a.prazo_minutos : 30,
        ...(text(a.onde).trim() ? { onde: text(a.onde).trim() } : {}),
      })
    },
  },
  {
    nome: 'falar',
    grupo: 'conversas',
    nivel: 'write',
    categoria: 'agentes',
    descricao:
      'Sends a message in a team channel (para: "#name") or to a person (para: their name), outside this conversation. ' +
      'In a channel, tag colleagues with @Name so they read and answer there. Use it to notify, agree or ask something of ' +
      'whoever is not here; to ask for work and wait for the result, use chamar_agente. In this conversation, just answer.',
    parametros: obj(
      {
        para: str('"#channel" or the name of a person on the team'),
        texto: str('the message, short and direct; @Name tags an agent'),
      },
      ['para', 'texto'],
    ),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.conversa.falarCom', { para: text(a.para) }),
    async executa(ctx, a) {
      const target = text(a.para).trim()
      const msg = text(a.texto).trim().slice(0, 4000)
      if (!target || !msg) throw new Error('say to whom and what')
      const ws = ctx.agente.workspaceId
      const already = ctx.partes.filter((p) => p.tipo === 'speech').length
      if (already >= MAX_UTTERANCES)
        throw new Error(
          `you already sent ${already} messages outside here in this task; finish with what you have`,
        )
      const colleague = placeAgentOf(ctx, target)
      if (colleague)
        throw new Error(
          `${colleague.nome} is an agent, not a person or channel. To ask for something and wait for the answer, use chamar_agente; to just notify, write in a channel tagging @${colleague.nome}.`,
        )
      let conversationId: Id
      let where: string
      if (target.startsWith('#')) {
        const name = target.slice(1).trim().toLowerCase()
        const channel = ctx.db.channels(ws).find((c) => c.nome.toLowerCase() === name && !c.arquivada)
        if (!channel) {
          const names = ctx.db
            .channels(ws)
            .filter((c) => !c.arquivada)
            .map((c) => `#${c.nome}`)
            .slice(0, 12)
          throw new Error(`there is no channel ${target}. Channels: ${names.join(', ') || 'none'}`)
        }
        if (!ctx.db.participants(channel.id).some((p) => p.tipo === 'agent' && p.id === ctx.agente.id))
          throw new Error(`you are not in ${target}; ask a person to add you`)
        if (channel.id === ctx.execucao.conversaId) return 'This is this conversation: just answer here.'
        conversationId = channel.id
        where = `#${channel.nome}`
      } else {
        const person = ctx.db.members(ws).find((m) => m.nome.toLowerCase() === target.toLowerCase())
        if (!person) {
          const names = ctx.db
            .members(ws)
            .map((m) => m.nome)
            .slice(0, 12)
          throw new Error(`there is nobody called ${target} on the team. People: ${names.join(', ')}`)
        }
        if (!ctx.direta) throw new Error('cannot talk to people from here')
        conversationId = ctx.direta(person.id, ctx.agente)
        if (conversationId === ctx.execucao.conversaId) return 'This is this conversation: just answer here.'
        where = person.nome
      }
      const key = onceKey('message', conversationId, '', msg)
      const before = ctx.db.runDone(ctx.execucao.id, key)
      if (before && ctx.db.message(before))
        return `This same message was already sent in ${where} in this run; it was not sent again.`
      const m = ctx.db.createMessage({
        conversaId: conversationId,
        autorTipo: 'agent',
        autorId: ctx.agente.id,
        texto: msg,
      })
      ctx.db.markRunDone(ctx.execucao.id, key, m.id)
      ctx.avisa({ tipo: 'mensagem', conversaId: conversationId, mensagem: m })
      ctx.partes.push({ tipo: 'speech', conversaId: conversationId, mensagemId: m.id, onde: where })
      const events = ctx.db.runEvents(ctx.execucao.id)
      const ofPerson = events.some((ev) => ev.tipo === 'message' && ev.chave?.startsWith('mensagem:'))
      const step = (ofPerson ? 0 : Math.max(0, ...events.map((ev) => keyDepth(ev.chave)))) + 1
      const marked: string[] = []
      if (target.startsWith('#') && ctx.recebe && step <= MAX_CHAIN)
        for (const id of textMarked(
          msg,
          ctx.db.agents(ws).filter((x) => !x.arquivado),
        )) {
          const destination = ctx.db.agent(id)
          if (!destination || destination.id === ctx.agente.id || marked.includes(destination.nome)) continue
          if (ctx.db.addParticipant(conversationId, { tipo: 'agent', id: destination.id })) {
            const conversation = ctx.db.conversation(conversationId)
            if (conversation) ctx.avisa({ tipo: 'conversa', conversa: conversation })
          }
          ctx.recebe({
            workspaceId: ws,
            agenteId: destination.id,
            tipo: 'message',
            chave: `fala:${m.id}:${destination.id}:${step}`,
            conversaId: conversationId,
            pessoaId: ctx.execucao.pessoaId,
            texto: `${ctx.agente.nome} wrote in ${where}: ${msg}`,
            titulo: msg.slice(0, 80),
          })
          marked.push(destination.nome)
        }
      return `Sent in ${where}.${marked.length ? ` ${marked.join(', ')} will read it and answer there.` : ''}`
    },
  },
  {
    nome: 'avisar_agora',
    grupo: 'conversas',
    nivel: 'read',
    categoria: 'agentes',
    descricao:
      'Before a job that will take more than a minute (research, browser, several files, long commands), ' +
      'say in one short line, right away, what you are going to do ("I will open the dashboard and check today\'s orders."). The person ' +
      'sees the line in the conversation while you work. Once per task. Never a result, a deadline, a question ' +
      'or a request for a key: the result goes in the answer. For something quick, just answer.',
    parametros: obj({ texto: str("one line, up to 200 characters, in the person's language") }, ['texto']),
    risco: () => 'low',
    titulo: (a) => text(a.texto).slice(0, 120),
    async executa(ctx, a) {
      const e = ctx.execucao
      if (!e.conversaId || !e.pessoaId || e.rotinaId || e.delegacaoId)
        return 'Nobody is waiting in the conversation here: just do the work.'
      if (saidNow.has(e.id))
        return 'You already said what you are going to do in this task: carry on with the work.'
      const line = nowLine(text(a.texto))
      if (!line)
        throw new Error('send a short line saying what you are going to do, with no keys or passwords')
      saidNow.add(e.id)
      if (saidNow.size > 5000) saidNow.delete(saidNow.values().next().value as Id)
      const m = ctx.db.createMessage({
        conversaId: e.conversaId,
        threadId: e.threadId,
        autorTipo: 'agent',
        autorId: ctx.agente.id,
        texto: line,
        execucaoId: e.id,
      })
      ctx.avisa({ tipo: 'mensagem', conversaId: e.conversaId, mensagem: m })
      return 'The person has seen the line. Now do the work and answer with the result, without repeating the notice.'
    },
  },
  {
    nome: 'perguntar',
    grupo: 'conversas',
    nivel: 'read',
    pedePessoa: true,
    categoria: 'agentes',
    descricao:
      'Asks the person a question with options to tap (2 to 5), when you need a decision to carry on. ' +
      'You wait for the answer. Use it when the choice changes the work; for a small doubt, decide and say what you chose.',
    parametros: obj(
      {
        pergunta: str('the question, short'),
        opcoes: { type: 'array', items: { type: 'string' }, description: '2 to 5 short options' },
        outra: { type: 'boolean', description: 'let the person write another answer (default: yes)' },
      },
      ['pergunta', 'opcoes'],
    ),
    risco: () => 'low',
    titulo: (a) => text(a.pergunta).slice(0, 200),
    async executa(ctx) {
      const app = ctx.chamadaId ? ctx.db.callApproval(ctx.execucao.id, ctx.chamadaId) : null
      if (!app?.resposta) throw new Error('the person did not answer')
      return `The person answered: ${app.resposta}`
    },
  },
  {
    nome: 'reagir',
    grupo: 'conversas',
    nivel: 'read',
    categoria: 'agentes',
    descricao:
      `Reacts with an emoji to a message in the conversation (${REACTION_EMOJIS.join(' ')}). Without a message, reacts to the ` +
      'last message from a person here. Use it to confirm you saw it or to say thanks without filling the conversation: if the ' +
      `reaction is enough, answer only [[silence]] and nothing else is posted. Calling again with the same emoji removes the reaction.`,
    parametros: obj(
      {
        emoji: { type: 'string', enum: [...REACTION_EMOJIS], description: 'the emoji' },
        mensagem: str('message id; default: the last message from a person in this conversation'),
      },
      ['emoji'],
    ),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.conversa.reagir', { emoji: text(a.emoji) }),
    async executa(ctx, a) {
      const conversationId = ctx.execucao.conversaId
      if (!conversationId) return 'Reactions only in a conversation.'
      const emoji = text(a.emoji)
      if (!(REACTION_EMOJIS as readonly string[]).includes(emoji))
        throw new Error(`emoji not in the list: use ${REACTION_EMOJIS.join(' ')}`)
      const id = text(a.mensagem).trim()
      const target = id
        ? ctx.db.message(id)
        : ctx.db
            .messages(conversationId, {
              ...(ctx.execucao.threadId ? { threadId: ctx.execucao.threadId } : {}),
              limite: 30,
            })
            .filter((m) => m.autorTipo === 'person')
            .at(-1)
      if (!target || target.conversaId !== conversationId)
        throw new Error('I did not find that message in this conversation')
      const pos = ctx.db.toggleReaction(target.id, { tipo: 'agent', id: ctx.agente.id }, emoji)
      const fresh = ctx.db.message(target.id)
      if (fresh) ctx.avisa({ tipo: 'mensagem-alterada', conversaId: conversationId, mensagem: fresh })
      return pos ? `Reacted ${emoji}.` : `Removed the reaction ${emoji}.`
    },
  },
  {
    nome: 'abrir_enquete',
    grupo: 'conversas',
    nivel: 'read',
    categoria: 'agentes',
    descricao:
      'Opens a poll in your answer when a group needs to decide together (date, option, priority). Each ' +
      'person in the conversation votes; it closes at the deadline (default 24 h, up to 7 days) or when everyone voted, and the ' +
      'result comes back to you as a message. One per answer. For the decision of a single person, use ' +
      'oferecer_escolhas.',
    parametros: obj(
      {
        pergunta: str('the question, short'),
        opcoes: { type: 'array', items: { type: 'string' }, description: '2 to 8 short options' },
        multipla: { type: 'boolean', description: 'each person can tick more than one; default no' },
        horas: { type: 'number', description: 'in how many hours it closes; default 24, maximum 168' },
      },
      ['pergunta', 'opcoes'],
    ),
    risco: () => 'low',
    titulo: (a, t) => t('titulo.conversa.enquete', { pergunta: text(a.pergunta).slice(0, 160) }),
    async executa(ctx, a) {
      if (!ctx.execucao.conversaId || ctx.execucao.rotinaId)
        return 'Polls only in a conversation with people; here, just do the work.'
      const question = text(a.pergunta).trim().slice(0, 300)
      const options = (Array.isArray(a.opcoes) ? a.opcoes : [])
        .map((o) => text(o).replace(/\s+/g, ' ').trim().slice(0, 120))
        .filter(Boolean)
      if (!question) throw new Error('missing the question')
      if (options.length < 2 || options.length > 8) throw new Error('send 2 to 8 options')
      if (new Set(options.map((o) => o.toLowerCase())).size !== options.length)
        throw new Error('there are repeated options')
      if (ctx.partes.some((p) => p.tipo === 'poll')) throw new Error('there is already a poll in this answer')
      const hours = Math.min(Math.max(Number(a.horas) || 24, 1), 168)
      ctx.partes.push({
        tipo: 'poll',
        pergunta: question,
        opcoes: options,
        multipla: a.multipla === true,
        votos: {},
        fechaEm: Date.now() + hours * 3600_000,
        fechada: false,
      })
      return `The poll goes in your answer and closes in ${hours} h (or when everyone votes); the result arrives as a message. Finish with a short line, without repeating the options.`
    },
  },
  {
    nome: 'oferecer_escolhas',
    grupo: 'conversas',
    nivel: 'read',
    categoria: 'agentes',
    descricao:
      'When your answer ends by asking the person to choose between clear options, put the options in a card ' +
      'instead of a numbered list: they answer with a tap and the choice arrives as a message from them. It does not wait for the ' +
      'answer: afterwards, finish with a short line, without repeating the options. One per answer. Do not use it for an open ' +
      'question, a secret or an approval; for a decision you need in the middle of the work, use perguntar.',
    parametros: obj(
      {
        pergunta: str('the question, short'),
        opcoes: { type: 'array', items: { type: 'string' }, description: '2 to 6 short options' },
      },
      ['pergunta', 'opcoes'],
    ),
    risco: () => 'low',
    titulo: (a) => text(a.pergunta).slice(0, 200),
    async executa(ctx, a) {
      const question = text(a.pergunta).trim().slice(0, 300)
      const options = (Array.isArray(a.opcoes) ? a.opcoes : [])
        .map((o) => text(o).replace(/\s+/g, ' ').trim().slice(0, 120))
        .filter(Boolean)
      if (!question) throw new Error('missing the question')
      if (options.length < 2 || options.length > 6) throw new Error('send 2 to 6 options')
      if (new Set(options.map((o) => o.toLowerCase())).size !== options.length)
        throw new Error('there are repeated options')
      if (ctx.partes.some((p) => p.tipo === 'choices'))
        throw new Error('there is already an options card in this answer')
      ctx.partes.push({ tipo: 'choices', pergunta: question, opcoes: options })
      return 'The card with the options goes along with your answer. Finish with a short line, without repeating the options.'
    },
  },
]
