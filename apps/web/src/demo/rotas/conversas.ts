import type { Agent, Conversation, Message, Participant, ScheduledMessage } from '@broto/types'
import {
  adicionaParticipante,
  agente,
  agentePorNome,
  conversaParaLista,
  criaConversa,
  criaExecucao,
  criaMensagem,
  registra,
  resumoDe,
} from '../criadores'
import {
  agendadas,
  agora,
  avisa,
  conversas,
  ErroPedido,
  eu,
  habilidades,
  mensagens,
  participantes,
  pessoas,
  ws,
} from '../estado'
import { enfileira } from '../execucao'
import { exige, type Pedido, type Resposta } from '../servidor'

const comRespostas = (m: Message): Message => ({
  ...m,
  respostas: mensagens.filter((r) => r.threadId === m.id).length,
})

function enviaMensagem(conv: (typeof conversas)[number], texto: string, threadId: string | null) {
  if (!texto.trim()) throw new ErroPedido(400, 'Write something.')
  const m = criaMensagem({
    conversaId: conv.id,
    threadId,
    autorTipo: 'person',
    autorId: eu.id,
    texto: texto.trim(),
  })
  conv.lidaEm = agora()
  avisa({ tipo: 'mensagem', conversaId: conv.id, mensagem: m })
  const alvos = new Map<string, Agent>()
  if (conv.tipo === 'direct' && conv.agenteId) {
    const a = agente(conv.agenteId)
    if (a && !a.arquivado) alvos.set(a.id, a)
  }
  for (const [, n] of texto.matchAll(/@([\p{L}\d_-]+)/gu)) {
    const a = n ? agentePorNome(n) : null
    if (a) {
      alvos.set(a.id, a)
      adicionaParticipante(conv.id, { tipo: 'agent', id: a.id })
    }
  }
  let pedido = texto
  let titulo: string | undefined
  const barra = texto.trim().match(/^\/([a-z0-9-]+)\b\s*([\s\S]*)$/)
  const h = barra ? habilidades.find((x) => x.nome === barra[1]) : undefined
  if (h) {
    h.usos++
    avisa({ tipo: 'habilidade', habilidade: h })
    pedido = `Skill /${h.nome}: ${h.titulo}${barra?.[2] ? ` · ${barra[2]}` : ''}`
    titulo = h.titulo
  }
  for (const a of alvos.values()) {
    const e = criaExecucao({
      agenteId: a.id,
      conversaId: conv.id,
      threadId,
      pessoaId: eu.id,
      pedido,
      ...(titulo ? { titulo } : {}),
    })
    avisa({ tipo: 'execucao', execucao: e })
    enfileira(e)
  }
  return m
}

export function rotas(p: Pedido): Resposta | undefined {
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
          if (!nome) throw new ErroPedido(400, 'Give the channel a name.')
          const parts: Participant[] = [
            ...pessoas.map((x) => ({ tipo: 'person' as const, id: x.id })),
            ...((b.agentes as string[] | undefined) ?? [])
              .filter((id) => agente(id))
              .map((id) => ({ tipo: 'agent' as const, id })),
          ]
          const c = criaConversa('channel', nome, parts, { descricao: String(b.descricao ?? '') })
          const lista = conversaParaLista(c)
          avisa({ tipo: 'conversa', conversa: lista })
          return [201, lista]
        }
        break
      }
      const conv = exige(
        conversas.find((c) => c.id === r3),
        'Conversation not found.',
      )
      if (r4 === 'refazer') {
        const lista = mensagens
          .filter((x) => x.conversaId === conv.id)
          .sort((x, y) => x.criadoEm - y.criadoEm)
        const pedido = [...lista].reverse().find((x) => x.autorTipo === 'person')
        if (!pedido) throw new ErroPedido(400, 'There is no request to redo.')
        const quem =
          conv.agenteId ??
          [...lista].reverse().find((x) => x.autorTipo === 'agent' && x.criadoEm > pedido.criadoEm)?.autorId
        const a = exige(quem ? agente(quem) : null, 'No agent to redo it.')
        const e = criaExecucao({
          agenteId: a.id,
          conversaId: conv.id,
          threadId: (b.threadId as string | null) ?? null,
          pedido: pedido.texto,
          titulo: resumoDe(pedido.texto),
        })
        avisa({ tipo: 'execucao', execucao: e })
        enfileira(e)
        return [201, e]
      }
      if (!r4) {
        if (m === 'DELETE') {
          if (conv.tipo !== 'channel') throw new ErroPedido(400, 'Only channels can be deleted.')
          conversas.splice(conversas.indexOf(conv), 1)
          registra('conversa.apagada', `Deleted the channel #${conv.nome}`, { tipo: 'person', id: eu.id })
          return [200, { ok: true }]
        }
        if (m === 'PATCH') {
          if (typeof b.nome === 'string') conv.nome = b.nome
          if (typeof b.descricao === 'string') conv.descricao = b.descricao
          if (Array.isArray(b.permissoes)) {
            conv.permissoes = b.permissoes as Conversation['permissoes']
            registra('conversa.permissoes', `Changed the permissions of #${conv.nome}`, {
              tipo: 'person',
              id: eu.id,
            })
          }
          avisa({ tipo: 'conversa', conversa: conversaParaLista(conv) })
          return [200, conversaParaLista(conv)]
        }
        return [200, { conversa: conversaParaLista(conv), participantes: participantes.get(conv.id) ?? [] }]
      }
      if (r4 === 'participantes') {
        const alvo = { tipo: b.tipo as Participant['tipo'], id: String(b.id) }
        if (b.remover)
          participantes.set(
            conv.id,
            (participantes.get(conv.id) ?? []).filter((x) => !(x.tipo === alvo.tipo && x.id === alvo.id)),
          )
        else adicionaParticipante(conv.id, alvo)
        avisa({ tipo: 'conversa', conversa: conversaParaLista(conv) })
        return [200, participantes.get(conv.id) ?? []]
      }
      if (r4 === 'agendadas' && m === 'POST') {
        const conv = exige(conversas.find((x) => x.id === r3))
        const quando = Number(b.quando)
        if (!(quando > Date.now() + 60_000))
          throw new ErroPedido(400, 'Pick a time at least 1 minute from now.')
        const a: ScheduledMessage = {
          id: `ag${agendadas.length + 1}`,
          workspaceId: ws.id,
          conversaId: conv.id,
          threadId: (b.threadId as string | null) ?? null,
          pessoaId: eu.id,
          texto: String(b.texto ?? ''),
          quando,
          estado: 'scheduled',
          motivo: null,
          mensagemId: null,
          criadoEm: Date.now(),
          enviadaEm: null,
        }
        agendadas.push(a)
        avisa({ tipo: 'agendada', agendada: a })
        return [201, { ...a, onde: conv.nome }]
      }
      if (r4 === 'lida') {
        conv.lidaEm = agora()
        return [200, { ok: true }]
      }
      if (r4 === 'mensagens') {
        if (m === 'POST')
          return [201, enviaMensagem(conv, String(b.texto ?? ''), (b.threadId as string | null) ?? null)]
        const thread = p.busca.get('thread')
        const lista = thread
          ? mensagens.filter((x) => x.conversaId === conv.id && (x.threadId === thread || x.id === thread))
          : mensagens.filter((x) => x.conversaId === conv.id && !x.threadId).map(comRespostas)
        return [200, lista.sort((x, y) => x.criadoEm - y.criadoEm).slice(-100)]
      }
      break
    }
  }
  return undefined
}
