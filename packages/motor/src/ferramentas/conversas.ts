import {
  dataHoraNoFuso,
  EMOJIS_DE_REACAO,
  type Id,
  MAX_CADEIA,
  marcadosNoTexto,
  profundidadeDaChave,
  redige,
} from '@broto/tipos'
import { type Ferramenta, fusoDe, obj, str, texto } from './comum'

export function linhaDeAgora(t: string): string | null {
  const linha = t
    .replace(/\s+/g, ' ')
    .replace(/@(?=[\p{L}\d_-])/gu, '')
    .trim()
  if (!linha) return null
  if (redige(linha) !== linha) return null
  return linha.length > 200 ? `${linha.slice(0, 199).trimEnd()}…` : linha
}

const disseAgora = new Set<Id>()

const MAX_FALAS = 5

function agenteNoLugarDe(ctx: Parameters<Ferramenta['executa']>[0], para: string) {
  const ws = ctx.agente.workspaceId
  const nome = para.replace(/^[#@]/, '').trim().toLowerCase()
  const agente = ctx.db.agentes(ws).find((a) => !a.arquivado && a.nome.toLowerCase() === nome)
  if (!agente) return null
  const canal =
    para.startsWith('#') && ctx.db.canais(ws).some((c) => !c.arquivada && c.nome.toLowerCase() === nome)
  const pessoa = !para.startsWith('#') && ctx.db.membros(ws).some((m) => m.nome.toLowerCase() === nome)
  return canal || pessoa ? null : agente
}

export const ORDEM = 7

export const ferramentas: Ferramenta[] = [
  {
    nome: 'buscar_na_conversa',
    grupo: 'conversas',
    nivel: 'ler',
    categoria: 'conhecimento',
    descricao:
      'Searches this conversation for old messages containing the given words: what someone said, decided or asked before.',
    parametros: obj({ palavras: str('words the message must contain') }, ['palavras']),
    risco: () => 'baixo',
    titulo: (a) => `Search "${texto(a.palavras)}" in the conversation`,
    async executa(ctx, a) {
      if (!ctx.execucao.conversaId) return 'This work is not in a conversation.'
      const achadas = ctx.db.buscaNaConversa(ctx.execucao.conversaId, texto(a.palavras))
      if (!achadas.length) return 'No message with these words in this conversation.'
      const nome = (tipo: string, id: Id | null) =>
        (id && (tipo === 'agente' ? ctx.db.agente(id)?.nome : ctx.db.pessoa(id)?.nome)) || '?'
      return achadas
        .map(
          (m) =>
            `${dataHoraNoFuso(m.criadoEm, fusoDe(ctx))} - ${nome(m.autorTipo, m.autorId)}: ${m.texto.slice(0, 600)}`,
        )
        .join('\n')
    },
  },
  {
    nome: 'chamar_agente',
    grupo: 'conversas',
    nivel: 'escrever',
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
    risco: () => 'baixo',
    titulo: (a) => `Ask ${texto(a.agente)}`,
    async executa(ctx, a) {
      if (!ctx.delega) throw new Error('cannot call another agent from here')
      return ctx.delega({
        agente: texto(a.agente),
        pedido: texto(a.pedido),
        contexto: texto(a.contexto),
        formato: texto(a.formato),
        limites: texto(a.limites),
        esperar: a.esperar !== false,
        prazoMin: typeof a.prazo_minutos === 'number' ? a.prazo_minutos : 30,
        ...(texto(a.onde).trim() ? { onde: texto(a.onde).trim() } : {}),
      })
    },
  },
  {
    nome: 'falar',
    grupo: 'conversas',
    nivel: 'escrever',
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
    risco: () => 'baixo',
    titulo: (a) => `Talk to ${texto(a.para)}`,
    async executa(ctx, a) {
      const para = texto(a.para).trim()
      const msg = texto(a.texto).trim().slice(0, 4000)
      if (!para || !msg) throw new Error('say to whom and what')
      const ws = ctx.agente.workspaceId
      const ja = ctx.partes.filter((p) => p.tipo === 'fala').length
      if (ja >= MAX_FALAS)
        throw new Error(
          `you already sent ${ja} messages outside here in this task; finish with what you have`,
        )
      const colega = agenteNoLugarDe(ctx, para)
      if (colega)
        throw new Error(
          `${colega.nome} is an agent, not a person or channel. To ask for something and wait for the answer, use chamar_agente; to just notify, write in a channel tagging @${colega.nome}.`,
        )
      let conversaId: Id
      let onde: string
      if (para.startsWith('#')) {
        const nome = para.slice(1).trim().toLowerCase()
        const canal = ctx.db.canais(ws).find((c) => c.nome.toLowerCase() === nome && !c.arquivada)
        if (!canal) {
          const nomes = ctx.db
            .canais(ws)
            .filter((c) => !c.arquivada)
            .map((c) => `#${c.nome}`)
            .slice(0, 12)
          throw new Error(`there is no channel ${para}. Channels: ${nomes.join(', ') || 'none'}`)
        }
        if (!ctx.db.participantes(canal.id).some((p) => p.tipo === 'agente' && p.id === ctx.agente.id))
          throw new Error(`you are not in ${para}; ask a person to add you`)
        if (canal.id === ctx.execucao.conversaId) return 'This is this conversation: just answer here.'
        conversaId = canal.id
        onde = `#${canal.nome}`
      } else {
        const pessoa = ctx.db.membros(ws).find((m) => m.nome.toLowerCase() === para.toLowerCase())
        if (!pessoa) {
          const nomes = ctx.db
            .membros(ws)
            .map((m) => m.nome)
            .slice(0, 12)
          throw new Error(`there is nobody called ${para} on the team. People: ${nomes.join(', ')}`)
        }
        if (!ctx.direta) throw new Error('cannot talk to people from here')
        conversaId = ctx.direta(pessoa.id, ctx.agente)
        if (conversaId === ctx.execucao.conversaId) return 'This is this conversation: just answer here.'
        onde = pessoa.nome
      }
      const m = ctx.db.criaMensagem({ conversaId, autorTipo: 'agente', autorId: ctx.agente.id, texto: msg })
      ctx.avisa({ tipo: 'mensagem', conversaId, mensagem: m })
      ctx.partes.push({ tipo: 'fala', conversaId, mensagemId: m.id, onde })
      const eventos = ctx.db.eventosDaExecucao(ctx.execucao.id)
      const daPessoa = eventos.some((ev) => ev.tipo === 'mensagem' && ev.chave?.startsWith('mensagem:'))
      const passo = (daPessoa ? 0 : Math.max(0, ...eventos.map((ev) => profundidadeDaChave(ev.chave)))) + 1
      const marcados: string[] = []
      if (para.startsWith('#') && ctx.recebe && passo <= MAX_CADEIA)
        for (const id of marcadosNoTexto(
          msg,
          ctx.db.agentes(ws).filter((x) => !x.arquivado),
        )) {
          const alvo = ctx.db.agente(id)
          if (!alvo || alvo.id === ctx.agente.id || marcados.includes(alvo.nome)) continue
          ctx.db.adicionaParticipante(conversaId, { tipo: 'agente', id: alvo.id })
          ctx.recebe({
            workspaceId: ws,
            agenteId: alvo.id,
            tipo: 'mensagem',
            chave: `fala:${m.id}:${alvo.id}:${passo}`,
            conversaId,
            pessoaId: ctx.execucao.pessoaId,
            texto: `${ctx.agente.nome} wrote in ${onde}: ${msg}`,
            titulo: msg.slice(0, 80),
          })
          marcados.push(alvo.nome)
        }
      return `Sent in ${onde}.${marcados.length ? ` ${marcados.join(', ')} will read it and answer there.` : ''}`
    },
  },
  {
    nome: 'avisar_agora',
    grupo: 'conversas',
    nivel: 'ler',
    categoria: 'agentes',
    descricao:
      'Before a job that will take more than a minute (research, browser, several files, long commands), ' +
      'say in one short line, right away, what you are going to do ("I will open the dashboard and check today\'s orders."). The person ' +
      'sees the line in the conversation while you work. Once per task. Never a result, a deadline, a question ' +
      'or a request for a key: the result goes in the answer. For something quick, just answer.',
    parametros: obj({ texto: str("one line, up to 200 characters, in the person's language") }, ['texto']),
    risco: () => 'baixo',
    titulo: (a) => texto(a.texto).slice(0, 120),
    async executa(ctx, a) {
      const e = ctx.execucao
      if (!e.conversaId || !e.pessoaId || e.rotinaId || e.delegacaoId)
        return 'Nobody is waiting in the conversation here: just do the work.'
      if (disseAgora.has(e.id))
        return 'You already said what you are going to do in this task: carry on with the work.'
      const linha = linhaDeAgora(texto(a.texto))
      if (!linha)
        throw new Error('send a short line saying what you are going to do, with no keys or passwords')
      disseAgora.add(e.id)
      if (disseAgora.size > 5000) disseAgora.delete(disseAgora.values().next().value as Id)
      const m = ctx.db.criaMensagem({
        conversaId: e.conversaId,
        threadId: e.threadId,
        autorTipo: 'agente',
        autorId: ctx.agente.id,
        texto: linha,
        execucaoId: e.id,
      })
      ctx.avisa({ tipo: 'mensagem', conversaId: e.conversaId, mensagem: m })
      return 'The person has seen the line. Now do the work and answer with the result, without repeating the notice.'
    },
  },
  {
    nome: 'perguntar',
    grupo: 'conversas',
    nivel: 'ler',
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
    risco: () => 'baixo',
    titulo: (a) => texto(a.pergunta).slice(0, 200),
    async executa(ctx) {
      const ap = ctx.chamadaId ? ctx.db.aprovacaoDaChamada(ctx.execucao.id, ctx.chamadaId) : null
      if (!ap?.resposta) throw new Error('the person did not answer')
      return `The person answered: ${ap.resposta}`
    },
  },
  {
    nome: 'reagir',
    grupo: 'conversas',
    nivel: 'ler',
    categoria: 'agentes',
    descricao:
      `Reacts with an emoji to a message in the conversation (${EMOJIS_DE_REACAO.join(' ')}). Without a message, reacts to the ` +
      'last message from a person here. Use it to confirm you saw it or to say thanks without filling the conversation: if the ' +
      `reaction is enough, answer only [[silencio]] and nothing else is posted. Calling again with the same emoji removes the reaction.`,
    parametros: obj(
      {
        emoji: { type: 'string', enum: [...EMOJIS_DE_REACAO], description: 'the emoji' },
        mensagem: str('message id; default: the last message from a person in this conversation'),
      },
      ['emoji'],
    ),
    risco: () => 'baixo',
    titulo: (a) => `React ${texto(a.emoji)}`,
    async executa(ctx, a) {
      const conversaId = ctx.execucao.conversaId
      if (!conversaId) return 'Reactions only in a conversation.'
      const emoji = texto(a.emoji)
      if (!(EMOJIS_DE_REACAO as readonly string[]).includes(emoji))
        throw new Error(`emoji not in the list: use ${EMOJIS_DE_REACAO.join(' ')}`)
      const id = texto(a.mensagem).trim()
      const alvo = id
        ? ctx.db.mensagem(id)
        : ctx.db
            .mensagens(conversaId, {
              ...(ctx.execucao.threadId ? { threadId: ctx.execucao.threadId } : {}),
              limite: 30,
            })
            .filter((m) => m.autorTipo === 'pessoa')
            .at(-1)
      if (!alvo || alvo.conversaId !== conversaId)
        throw new Error('I did not find that message in this conversation')
      const pos = ctx.db.alternaReacao(alvo.id, { tipo: 'agente', id: ctx.agente.id }, emoji)
      const nova = ctx.db.mensagem(alvo.id)
      if (nova) ctx.avisa({ tipo: 'mensagem-alterada', conversaId, mensagem: nova })
      return pos ? `Reacted ${emoji}.` : `Removed the reaction ${emoji}.`
    },
  },
  {
    nome: 'abrir_enquete',
    grupo: 'conversas',
    nivel: 'ler',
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
    risco: () => 'baixo',
    titulo: (a) => `Poll: ${texto(a.pergunta).slice(0, 160)}`,
    async executa(ctx, a) {
      if (!ctx.execucao.conversaId || ctx.execucao.rotinaId)
        return 'Polls only in a conversation with people; here, just do the work.'
      const pergunta = texto(a.pergunta).trim().slice(0, 300)
      const opcoes = (Array.isArray(a.opcoes) ? a.opcoes : [])
        .map((o) => texto(o).replace(/\s+/g, ' ').trim().slice(0, 120))
        .filter(Boolean)
      if (!pergunta) throw new Error('missing the question')
      if (opcoes.length < 2 || opcoes.length > 8) throw new Error('send 2 to 8 options')
      if (new Set(opcoes.map((o) => o.toLowerCase())).size !== opcoes.length)
        throw new Error('there are repeated options')
      if (ctx.partes.some((p) => p.tipo === 'enquete'))
        throw new Error('there is already a poll in this answer')
      const horas = Math.min(Math.max(Number(a.horas) || 24, 1), 168)
      ctx.partes.push({
        tipo: 'enquete',
        pergunta,
        opcoes,
        multipla: a.multipla === true,
        votos: {},
        fechaEm: Date.now() + horas * 3600_000,
        fechada: false,
      })
      return `The poll goes in your answer and closes in ${horas} h (or when everyone votes); the result arrives as a message. Finish with a short line, without repeating the options.`
    },
  },
  {
    nome: 'oferecer_escolhas',
    grupo: 'conversas',
    nivel: 'ler',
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
    risco: () => 'baixo',
    titulo: (a) => texto(a.pergunta).slice(0, 200),
    async executa(ctx, a) {
      const pergunta = texto(a.pergunta).trim().slice(0, 300)
      const opcoes = (Array.isArray(a.opcoes) ? a.opcoes : [])
        .map((o) => texto(o).replace(/\s+/g, ' ').trim().slice(0, 120))
        .filter(Boolean)
      if (!pergunta) throw new Error('missing the question')
      if (opcoes.length < 2 || opcoes.length > 6) throw new Error('send 2 to 6 options')
      if (new Set(opcoes.map((o) => o.toLowerCase())).size !== opcoes.length)
        throw new Error('there are repeated options')
      if (ctx.partes.some((p) => p.tipo === 'escolhas'))
        throw new Error('there is already an options card in this answer')
      ctx.partes.push({ tipo: 'escolhas', pergunta, opcoes })
      return 'The card with the options goes along with your answer. Finish with a short line, without repeating the options.'
    },
  },
]
