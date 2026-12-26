import type { Agent } from './agent'
import type { Conversation, Message } from './conversation'
import { translate, translatePlural } from './i18n'
import type { Id } from './id'
import type { Proposal } from './management'
import type { WikiPage } from './memory'
import type { CheckRequest } from './prVerifier'
import type { AccountFailure, Approval, Run } from './run'
import { redact } from './safeLog'
import type { Delivery, Task } from './task'

export interface InboxItem {
  chave: string
  tipo:
    | 'aprovacao'
    | 'proposta'
    | 'pergunta'
    | 'enquete'
    | 'mencao'
    | 'direta'
    | 'thread'
    | 'falha'
    | 'entrega'
    | 'revisao'
    | 'wiki'
    | 'servidor'
    | 'verificacao'
  titulo: string
  texto: string
  em: number
  agenteId: Id | null
  autor: string
  alvo:
    | { tela: 'conversa'; conversaId: Id; threadId?: Id | null }
    | { tela: 'aprovar'; aprovacaoId: Id }
    | { tela: 'tarefa'; tarefaId: Id }
    | { tela: 'entrega'; entregaId: Id }
    | { tela: 'wiki'; paginaId: Id }
    | { tela: 'servidor' }
    | { tela: 'operacao' }
  pendente: boolean
  acao?:
    | { tipo: 'escolhas'; mensagemId: Id; opcoes: string[] }
    | { tipo: 'enquete'; mensagemId: Id; opcoes: string[]; multipla: boolean; fechaEm: number }
  onde?: string
  erro?: Partial<AccountFailure> & { detalhe: string }
}

export interface InboxData {
  pessoa: { id: Id; nome: string }
  agentes: Agent[]
  conversas: Conversation[]
  pessoas: { id: Id; nome: string }[]
  aprovacoes: Approval[]
  mensagens: Message[]
  execucoes: Run[]
  entregas: Delivery[]
  tarefas: Task[]
  paginas: WikiPage[]
  perguntas?: Message[]
  enquetes?: Message[]
  threads?: Message[]
  propostas?: Proposal[]
  avisosServidor?: { chave: string; titulo: string; texto: string; em: number }[]
  verificacoesParadas?: CheckRequest[]
  desde: number
}

const cutLine = (s: string, n = 160) => {
  const t = s.replace(/\s+/g, ' ').trim()
  return t.length > n ? `${t.slice(0, n - 1)}…` : t
}

const CLI_RAW_OUTPUT =
  /(saiu com|exited with) \d+\s*:|duration_api_ms|session_id|"is_error"|"usage"\s*:|^\s*[{[]/i

export function readableError(error: string): string {
  if (!CLI_RAW_OUTPUT.test(error)) return redact(error)
  if (/credit balance|insufficient|out of credits?|payment required|sem crédito/i.test(error))
    return translate('inbox.error.credit')
  if (/usage limit|limit reached|rate[ _-]?limit|too many requests|hit your limit/i.test(error))
    return translate('inbox.error.limit')
  if (/not logged in|\/login|invalid api key|authentication|unauthori[sz]ed|\b401\b|expired/i.test(error))
    return translate('inbox.error.login')
  return translate('inbox.error.failed')
}

const WITHOUT_VERIFIER: Record<string, string> = {
  no_candidate: 'inbox.noVerifier.noCandidate',
  exhausted: 'inbox.noVerifier.exhausted',
  no_verdict: 'inbox.noVerifier.noVerdict',
}

export function buildInbox(d: InboxData): InboxItem[] {
  const agent = (id: Id | null) => d.agentes.find((a) => a.id === id)
  const nameOf = (type: string, id: Id | null) =>
    type === 'agent'
      ? (agent(id)?.nome ?? translate('inbox.agent'))
      : (d.pessoas.find((p) => p.id === id)?.nome ?? translate('inbox.someone'))
  const items: InboxItem[] = []

  const personNames = [d.pessoa.nome, d.pessoa.nome.split(' ')[0] ?? '']
    .filter(Boolean)
    .map((n) => n.toLowerCase().replace(/\s+/g, ''))
  const mentionA = (text: string) =>
    [...text.matchAll(/@([\p{L}\d_-]+)/gu)].some((x) => personNames.includes((x[1] ?? '').toLowerCase()))
  const whereOf = (id: Id) => {
    const c = d.conversas.find((x) => x.id === id)
    if (!c) return undefined
    if (c.tipo === 'channel') return `#${c.nome}`
    const a = agent(c.agenteId)
    return a ? translate('inbox.chatWith', { name: a.nome }) : c.nome || undefined
  }

  for (const p of d.propostas ?? []) {
    if (p.estado !== 'open' || !p.conversaId) continue
    items.push({
      chave: `pr:${p.id}`,
      tipo: 'proposta',
      titulo: p.titulo,
      texto: cutLine(p.porque || translatePlural('inbox.changes', p.itens.length)),
      em: p.criadoEm,
      agenteId: p.agenteId,
      autor: agent(p.agenteId)?.nome ?? translate('inbox.agent'),
      alvo: { tela: 'conversa', conversaId: p.conversaId },
      pendente: true,
    })
  }

  for (const app of d.aprovacoes) {
    if (app.estado !== 'pending') continue
    items.push({
      chave: `ap:${app.id}`,
      tipo: 'aprovacao',
      titulo: app.titulo,
      texto: cutLine(app.resumo),
      em: app.criadoEm,
      agenteId: app.agenteId,
      autor: agent(app.agenteId)?.nome ?? translate('inbox.agent'),
      alvo: { tela: 'aprovar', aprovacaoId: app.id },
      pendente: true,
      ...(app.conversaId && whereOf(app.conversaId) ? { onde: whereOf(app.conversaId) } : {}),
    })
  }

  for (const t of d.tarefas) {
    if (t.estado !== 'review') continue
    items.push({
      chave: `rv:${t.id}:${t.atualizadoEm}`,
      tipo: 'revisao',
      titulo: `#${t.numero} ${t.titulo}`,
      texto: (t.provas ?? []).length
        ? translate('inbox.review.ready', { proofs: translatePlural('inbox.proofs', t.provas.length) })
        : translate('inbox.review.noProofs'),
      em: t.atualizadoEm,
      agenteId: t.agenteId,
      autor: agent(t.agenteId)?.nome ?? translate('inbox.someone'),
      alvo: { tela: 'tarefa', tarefaId: t.id },
      pendente: true,
    })
  }

  const samePlaceAuthor = (m: Message) => `${m.conversaId}|${m.threadId ?? ''}|${m.autorId}`
  const placeAuthorQuestionMoreNew = new Map<string, number>()
  for (const m of d.perguntas ?? []) {
    const p = m.partes.find((x) => x.tipo === 'choices')
    if (p?.tipo !== 'choices' || p.resposta) continue
    const k = samePlaceAuthor(m)
    placeAuthorQuestionMoreNew.set(k, Math.max(placeAuthorQuestionMoreNew.get(k) ?? 0, m.criadoEm))
  }
  for (const m of d.perguntas ?? []) {
    const p = m.partes.find((x) => x.tipo === 'choices')
    if (p?.tipo !== 'choices' || p.resposta) continue
    if (m.criadoEm < (placeAuthorQuestionMoreNew.get(samePlaceAuthor(m)) ?? 0)) continue
    const name = nameOf(m.autorTipo, m.autorId)
    const where = whereOf(m.conversaId)
    items.push({
      chave: `pg:${m.id}`,
      tipo: 'pergunta',
      titulo: cutLine(p.pergunta || translate('inbox.askedQuestion', { name: name }), 200),
      texto: cutLine(m.texto),
      em: m.criadoEm,
      agenteId: m.autorTipo === 'agent' ? m.autorId : null,
      autor: name,
      alvo: { tela: 'conversa', conversaId: m.conversaId, threadId: m.threadId },
      pendente: true,
      acao: { tipo: 'escolhas', mensagemId: m.id, opcoes: p.opcoes },
      ...(where ? { onde: where } : {}),
    })
  }

  for (const m of d.enquetes ?? []) {
    const p = m.partes.find((x) => x.tipo === 'poll')
    if (p?.tipo !== 'poll' || p.fechada || p.votos[d.pessoa.id]?.length) continue
    const name = nameOf(m.autorTipo, m.autorId)
    const where = whereOf(m.conversaId)
    items.push({
      chave: `eq:${m.id}`,
      tipo: 'enquete',
      titulo: cutLine(p.pergunta, 200),
      texto: where
        ? translate('inbox.pollWhere', { name: name, where: where })
        : translate('inbox.poll', { name: name }),
      em: m.criadoEm,
      agenteId: m.autorTipo === 'agent' ? m.autorId : null,
      autor: name,
      alvo: { tela: 'conversa', conversaId: m.conversaId, threadId: m.threadId },
      pendente: true,
      acao: { tipo: 'enquete', mensagemId: m.id, opcoes: p.opcoes, multipla: p.multipla, fechaEm: p.fechaEm },
      ...(where ? { onde: where } : {}),
    })
  }

  for (const c of d.conversas) {
    if (c.tipo !== 'direct' || !c.naoLidas || !c.ultimaEm || c.ultimaEm < d.desde || !c.previa) continue
    if (c.previa.autorTipo === 'person' && c.previa.autorId === d.pessoa.id) continue
    const name = nameOf(c.previa.autorTipo, c.previa.autorId)
    items.push({
      chave: `dm:${c.id}:${c.ultimaEm}`,
      tipo: 'direta',
      titulo: translate('inbox.sentMessages', {
        name: name,
        count: translatePlural('inbox.messages', c.naoLidas),
      }),
      texto: cutLine(c.previa.texto),
      em: c.ultimaEm,
      agenteId: c.previa.autorTipo === 'agent' ? c.previa.autorId : null,
      autor: name,
      alvo: { tela: 'conversa', conversaId: c.id },
      pendente: false,
      onde: translate('inbox.directMessage'),
    })
  }

  const byThread = new Map<Id, Message[]>()
  for (const m of d.threads ?? []) {
    if (!m.threadId || m.criadoEm < d.desde || (m.autorTipo === 'person' && m.autorId === d.pessoa.id))
      continue
    if (mentionA(m.texto)) continue
    byThread.set(m.threadId, [...(byThread.get(m.threadId) ?? []), m])
  }
  for (const [threadId, ms] of byThread) {
    const lastOne = ms.reduce((a, b) =>
      b.criadoEm > a.criadoEm || (b.criadoEm === a.criadoEm && b.id > a.id) ? b : a,
    )
    const name = nameOf(lastOne.autorTipo, lastOne.autorId)
    const where = whereOf(lastOne.conversaId)
    items.push({
      chave: `th:${threadId}:${lastOne.id}`,
      tipo: 'thread',
      titulo: `${translate(where ? 'inbox.threadReplyWhere' : 'inbox.threadReply', { name: name, where: where ?? '' })}${ms.length > 1 ? ` (${translatePlural('inbox.replies', ms.length)})` : ''}`,
      texto: cutLine(lastOne.texto),
      em: lastOne.criadoEm,
      agenteId: lastOne.autorTipo === 'agent' ? lastOne.autorId : null,
      autor: name,
      alvo: { tela: 'conversa', conversaId: lastOne.conversaId, threadId },
      pendente: false,
      ...(where ? { onde: where } : {}),
    })
  }

  const names = [d.pessoa.nome, d.pessoa.nome.split(' ')[0] ?? '']
    .filter(Boolean)
    .map((n) => n.toLowerCase().replace(/\s+/g, ''))
  const conversation = (id: Id) => d.conversas.find((c) => c.id === id)
  for (const m of d.mensagens) {
    if (m.criadoEm < d.desde || (m.autorTipo === 'person' && m.autorId === d.pessoa.id)) continue
    const cited = [...m.texto.matchAll(/@([\p{L}\d_-]+)/gu)].map((x) => (x[1] ?? '').toLowerCase())
    if (!cited.some((c) => names.includes(c))) continue
    const c = conversation(m.conversaId)
    items.push({
      chave: `mn:${m.id}`,
      tipo: 'mencao',
      titulo: translate(c?.tipo === 'channel' ? 'inbox.mentionedChannel' : 'inbox.mentioned', {
        name: nameOf(m.autorTipo, m.autorId),
        channel: c?.nome ?? '',
      }),
      texto: cutLine(m.texto),
      em: m.criadoEm,
      agenteId: m.autorTipo === 'agent' ? m.autorId : null,
      autor: nameOf(m.autorTipo, m.autorId),
      alvo: { tela: 'conversa', conversaId: m.conversaId, threadId: m.threadId },
      pendente: false,
      ...(whereOf(m.conversaId) ? { onde: whereOf(m.conversaId) } : {}),
    })
  }

  for (const e of d.execucoes) {
    if (e.estado !== 'failed' || e.atualizadoEm < d.desde) continue
    items.push({
      chave: `fl:${e.id}`,
      tipo: 'falha',
      titulo: translate('inbox.failedToFinish', {
        name: agent(e.agenteId)?.nome ?? translate('inbox.anAgent'),
      }),
      texto: cutLine(`${e.titulo}${e.erro ? `: ${readableError(e.erro)}` : ''}`),
      erro: { ...e.accountFailure, detalhe: e.erro ? readableError(e.erro) : '' },
      em: e.atualizadoEm,
      agenteId: e.agenteId,
      autor: agent(e.agenteId)?.nome ?? translate('inbox.agent'),
      alvo: e.conversaId
        ? { tela: 'conversa', conversaId: e.conversaId, threadId: e.threadId }
        : { tela: 'tarefa', tarefaId: e.tarefaId ?? '' },
      pendente: false,
    })
  }

  for (const en of d.entregas) {
    if (en.criadoEm < d.desde) continue
    items.push({
      chave: `en:${en.id}`,
      tipo: 'entrega',
      titulo: en.titulo,
      texto: translate('inbox.delivered', {
        name: agent(en.agenteId)?.nome ?? translate('inbox.anAgent'),
        format: en.formato.toUpperCase(),
      }),
      em: en.criadoEm,
      agenteId: en.agenteId,
      autor: agent(en.agenteId)?.nome ?? translate('inbox.agent'),
      alvo: { tela: 'entrega', entregaId: en.id },
      pendente: false,
    })
  }

  for (const p of d.paginas) {
    if (p.editorTipo !== 'agent' || p.atualizadoEm < d.desde) continue
    const name = agent(p.editorId)?.nome ?? translate('inbox.anAgent')
    items.push({
      chave: `wk:${p.id}:${p.atualizadoEm}`,
      tipo: 'wiki',
      titulo: p.titulo,
      texto: translate(p.criadoEm === p.atualizadoEm ? 'inbox.wikiCreated' : 'inbox.wikiUpdated', {
        name: name,
      }),
      em: p.atualizadoEm,
      agenteId: p.editorId,
      autor: name,
      alvo: { tela: 'wiki', paginaId: p.id },
      pendente: false,
    })
  }

  for (const p of d.verificacoesParadas ?? []) {
    if (!(p.estado in WITHOUT_VERIFIER) || p.atualizadoEm < d.desde) continue
    items.push({
      chave: `vf:${p.id}`,
      tipo: 'verificacao',
      titulo: translate('inbox.noVerifier.title', { number: p.numero, repo: p.repositorio }),
      texto: translate(WITHOUT_VERIFIER[p.estado] ?? ''),
      em: p.atualizadoEm,
      agenteId: p.autorId,
      autor: agent(p.autorId)?.nome ?? translate('inbox.agent'),
      alvo: { tela: 'operacao' },
      pendente: true,
    })
  }

  for (const a of d.avisosServidor ?? []) {
    items.push({
      ...a,
      tipo: 'servidor',
      agenteId: null,
      autor: translate('inbox.server'),
      alvo: { tela: 'servidor' },
      pendente: true,
    })
  }

  return items.sort((a, b) => Number(b.pendente) - Number(a.pendente) || b.em - a.em)
}

export type HealthState = 'ok' | 'atencao' | 'problema'

export interface HealthLine {
  id: 'versao' | 'atualizacao' | 'copia' | 'https' | 'disco' | `maquina:${string}`
  titulo: string
  detalhe: string
  estado: HealthState
  uso?: number
  acao: { id: 'copiar' | 'atualizar' | 'https' | 'liberar-disco' | 'ver-maquina'; rotulo: string } | null
}

export interface InboxHealthServer {
  geradoEm: number
  estado: HealthState
  linhas: HealthLine[]
}
