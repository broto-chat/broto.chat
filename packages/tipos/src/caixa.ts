import type { Agente } from './agente'
import type { Conversa, Mensagem } from './conversa'
import type { ErroContaIa } from './erroConta'
import type { Aprovacao, Execucao } from './execucao'
import type { Proposta } from './gestao'
import { traduz, traduzPlural } from './i18n'
import type { Id } from './id'
import { redige } from './logSeguro'
import type { PaginaWiki } from './memoria'
import type { Entrega, Tarefa } from './tarefa'
import type { PedidoVerificacao } from './verificadorPr'

export interface ItemCaixa {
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
  erroConta?: ErroContaIa
  detalhe?: string
}

export interface DadosCaixa {
  pessoa: { id: Id; nome: string }
  agentes: Agente[]
  conversas: Conversa[]
  pessoas: { id: Id; nome: string }[]
  aprovacoes: Aprovacao[]
  mensagens: Mensagem[]
  execucoes: Execucao[]
  entregas: Entrega[]
  tarefas: Tarefa[]
  paginas: PaginaWiki[]
  perguntas?: Mensagem[]
  enquetes?: Mensagem[]
  threads?: Mensagem[]
  propostas?: Proposta[]
  avisosServidor?: { chave: string; titulo: string; texto: string; em: number }[]
  verificacoesParadas?: PedidoVerificacao[]
  desde: number
}

const cortaNumaLinha = (s: string, n = 160) => {
  const t = s.replace(/\s+/g, ' ').trim()
  return t.length > n ? `${t.slice(0, n - 1)}…` : t
}

const SAIDA_CRUA_DE_CLI =
  /(saiu com|exited with) \d+\s*:|duration_api_ms|session_id|"is_error"|"usage"\s*:|^\s*[{[]/i

export function erroLegivel(erro: string): string {
  if (!SAIDA_CRUA_DE_CLI.test(erro)) return redige(erro)
  if (/credit balance|insufficient|out of credits?|payment required|sem crédito/i.test(erro))
    return traduz('inbox.error.credit')
  if (/usage limit|limit reached|rate[ _-]?limit|too many requests|hit your limit/i.test(erro))
    return traduz('inbox.error.limit')
  if (/not logged in|\/login|invalid api key|authentication|unauthori[sz]ed|\b401\b|expired/i.test(erro))
    return traduz('inbox.error.login')
  return traduz('inbox.error.failed')
}

const ERRO_DE_CLI = /(saiu com|exited with) \d+\s*:/i
const LINHA_CRUA = /^[{[}\]]|"\w+"\s*:|duration_api_ms|session_id|is_error|^at\s/i
const CAMINHO_DE_ARQUIVO = /(?<![\w:/.])(?:~|[A-Z]:)?(?:[\\/][^\s\\/:'"()]+){2,}/g
const MAX_ERRO_ANTIGO = 120

export function erroAntigoLegivel(erro: string): string {
  if (ERRO_DE_CLI.test(erro)) return erroLegivel(erro)
  const linha = erro
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l && !LINHA_CRUA.test(l))
  if (!linha) return traduz('aiError.old.noReason')
  return cortaNumaLinha(redige(linha).replace(CAMINHO_DE_ARQUIVO, '…'), MAX_ERRO_ANTIGO)
}

function detalheDoErro(e: Execucao): string | undefined {
  if (!e.erro) return undefined
  const detalhe = redige(e.erro).slice(0, 600)
  return e.erroConta || detalhe !== erroAntigoLegivel(e.erro) ? detalhe : undefined
}

const SEM_VERIFICADOR: Record<string, string> = {
  no_candidate: 'inbox.noVerifier.noCandidate',
  exhausted: 'inbox.noVerifier.exhausted',
  no_verdict: 'inbox.noVerifier.noVerdict',
}

export function montaCaixa(d: DadosCaixa): ItemCaixa[] {
  const agente = (id: Id | null) => d.agentes.find((a) => a.id === id)
  const nomeDe = (tipo: string, id: Id | null) =>
    tipo === 'agente'
      ? (agente(id)?.nome ?? traduz('inbox.agent'))
      : (d.pessoas.find((p) => p.id === id)?.nome ?? traduz('inbox.someone'))
  const itens: ItemCaixa[] = []

  const nomesDaPessoa = [d.pessoa.nome, d.pessoa.nome.split(' ')[0] ?? '']
    .filter(Boolean)
    .map((n) => n.toLowerCase().replace(/\s+/g, ''))
  const mencionaA = (texto: string) =>
    [...texto.matchAll(/@([\p{L}\d_-]+)/gu)].some((x) => nomesDaPessoa.includes((x[1] ?? '').toLowerCase()))
  const ondeDe = (id: Id) => {
    const c = d.conversas.find((x) => x.id === id)
    if (!c) return undefined
    if (c.tipo === 'canal') return `#${c.nome}`
    const a = agente(c.agenteId)
    return a ? traduz('inbox.chatWith', { name: a.nome }) : c.nome || undefined
  }

  for (const p of d.propostas ?? []) {
    if (p.estado !== 'open' || !p.conversaId) continue
    itens.push({
      chave: `pr:${p.id}`,
      tipo: 'proposta',
      titulo: p.titulo,
      texto: cortaNumaLinha(p.porque || traduzPlural('inbox.changes', p.itens.length)),
      em: p.criadoEm,
      agenteId: p.agenteId,
      autor: agente(p.agenteId)?.nome ?? traduz('inbox.agent'),
      alvo: { tela: 'conversa', conversaId: p.conversaId },
      pendente: true,
    })
  }

  for (const ap of d.aprovacoes) {
    if (ap.estado !== 'pending') continue
    itens.push({
      chave: `ap:${ap.id}`,
      tipo: 'aprovacao',
      titulo: ap.titulo,
      texto: cortaNumaLinha(ap.resumo),
      em: ap.criadoEm,
      agenteId: ap.agenteId,
      autor: agente(ap.agenteId)?.nome ?? traduz('inbox.agent'),
      alvo: { tela: 'aprovar', aprovacaoId: ap.id },
      pendente: true,
      ...(ap.conversaId && ondeDe(ap.conversaId) ? { onde: ondeDe(ap.conversaId) } : {}),
    })
  }

  for (const t of d.tarefas) {
    if (t.estado !== 'review') continue
    itens.push({
      chave: `rv:${t.id}:${t.atualizadoEm}`,
      tipo: 'revisao',
      titulo: `#${t.numero} ${t.titulo}`,
      texto: (t.provas ?? []).length
        ? traduz('inbox.review.ready', { proofs: traduzPlural('inbox.proofs', t.provas.length) })
        : traduz('inbox.review.noProofs'),
      em: t.atualizadoEm,
      agenteId: t.agenteId,
      autor: agente(t.agenteId)?.nome ?? traduz('inbox.someone'),
      alvo: { tela: 'tarefa', tarefaId: t.id },
      pendente: true,
    })
  }

  const autorNoMesmoLugar = (m: Mensagem) => `${m.conversaId}|${m.threadId ?? ''}|${m.autorId}`
  const perguntaMaisNovaDoAutorNoLugar = new Map<string, number>()
  for (const m of d.perguntas ?? []) {
    const p = m.partes.find((x) => x.tipo === 'escolhas')
    if (p?.tipo !== 'escolhas' || p.resposta) continue
    const k = autorNoMesmoLugar(m)
    perguntaMaisNovaDoAutorNoLugar.set(k, Math.max(perguntaMaisNovaDoAutorNoLugar.get(k) ?? 0, m.criadoEm))
  }
  for (const m of d.perguntas ?? []) {
    const p = m.partes.find((x) => x.tipo === 'escolhas')
    if (p?.tipo !== 'escolhas' || p.resposta) continue
    if (m.criadoEm < (perguntaMaisNovaDoAutorNoLugar.get(autorNoMesmoLugar(m)) ?? 0)) continue
    const nome = nomeDe(m.autorTipo, m.autorId)
    const onde = ondeDe(m.conversaId)
    itens.push({
      chave: `pg:${m.id}`,
      tipo: 'pergunta',
      titulo: cortaNumaLinha(p.pergunta || traduz('inbox.askedQuestion', { name: nome }), 200),
      texto: cortaNumaLinha(m.texto),
      em: m.criadoEm,
      agenteId: m.autorTipo === 'agente' ? m.autorId : null,
      autor: nome,
      alvo: { tela: 'conversa', conversaId: m.conversaId, threadId: m.threadId },
      pendente: true,
      acao: { tipo: 'escolhas', mensagemId: m.id, opcoes: p.opcoes },
      ...(onde ? { onde } : {}),
    })
  }

  for (const m of d.enquetes ?? []) {
    const p = m.partes.find((x) => x.tipo === 'enquete')
    if (p?.tipo !== 'enquete' || p.fechada || p.votos[d.pessoa.id]?.length) continue
    const nome = nomeDe(m.autorTipo, m.autorId)
    const onde = ondeDe(m.conversaId)
    itens.push({
      chave: `eq:${m.id}`,
      tipo: 'enquete',
      titulo: cortaNumaLinha(p.pergunta, 200),
      texto: onde
        ? traduz('inbox.pollWhere', { name: nome, where: onde })
        : traduz('inbox.poll', { name: nome }),
      em: m.criadoEm,
      agenteId: m.autorTipo === 'agente' ? m.autorId : null,
      autor: nome,
      alvo: { tela: 'conversa', conversaId: m.conversaId, threadId: m.threadId },
      pendente: true,
      acao: { tipo: 'enquete', mensagemId: m.id, opcoes: p.opcoes, multipla: p.multipla, fechaEm: p.fechaEm },
      ...(onde ? { onde } : {}),
    })
  }

  for (const c of d.conversas) {
    if (c.tipo !== 'direta' || !c.naoLidas || !c.ultimaEm || c.ultimaEm < d.desde || !c.previa) continue
    if (c.previa.autorTipo === 'pessoa' && c.previa.autorId === d.pessoa.id) continue
    const nome = nomeDe(c.previa.autorTipo, c.previa.autorId)
    itens.push({
      chave: `dm:${c.id}:${c.ultimaEm}`,
      tipo: 'direta',
      titulo: traduz('inbox.sentMessages', { name: nome, count: traduzPlural('inbox.messages', c.naoLidas) }),
      texto: cortaNumaLinha(c.previa.texto),
      em: c.ultimaEm,
      agenteId: c.previa.autorTipo === 'agente' ? c.previa.autorId : null,
      autor: nome,
      alvo: { tela: 'conversa', conversaId: c.id },
      pendente: false,
      onde: traduz('inbox.directMessage'),
    })
  }

  const porThread = new Map<Id, Mensagem[]>()
  for (const m of d.threads ?? []) {
    if (!m.threadId || m.criadoEm < d.desde || (m.autorTipo === 'pessoa' && m.autorId === d.pessoa.id))
      continue
    if (mencionaA(m.texto)) continue
    porThread.set(m.threadId, [...(porThread.get(m.threadId) ?? []), m])
  }
  for (const [threadId, ms] of porThread) {
    const ultima = ms.reduce((a, b) =>
      b.criadoEm > a.criadoEm || (b.criadoEm === a.criadoEm && b.id > a.id) ? b : a,
    )
    const nome = nomeDe(ultima.autorTipo, ultima.autorId)
    const onde = ondeDe(ultima.conversaId)
    itens.push({
      chave: `th:${threadId}:${ultima.id}`,
      tipo: 'thread',
      titulo: `${traduz(onde ? 'inbox.threadReplyWhere' : 'inbox.threadReply', { name: nome, where: onde ?? '' })}${ms.length > 1 ? ` (${traduzPlural('inbox.replies', ms.length)})` : ''}`,
      texto: cortaNumaLinha(ultima.texto),
      em: ultima.criadoEm,
      agenteId: ultima.autorTipo === 'agente' ? ultima.autorId : null,
      autor: nome,
      alvo: { tela: 'conversa', conversaId: ultima.conversaId, threadId },
      pendente: false,
      ...(onde ? { onde } : {}),
    })
  }

  const nomes = [d.pessoa.nome, d.pessoa.nome.split(' ')[0] ?? '']
    .filter(Boolean)
    .map((n) => n.toLowerCase().replace(/\s+/g, ''))
  const conversa = (id: Id) => d.conversas.find((c) => c.id === id)
  for (const m of d.mensagens) {
    if (m.criadoEm < d.desde || (m.autorTipo === 'pessoa' && m.autorId === d.pessoa.id)) continue
    const citados = [...m.texto.matchAll(/@([\p{L}\d_-]+)/gu)].map((x) => (x[1] ?? '').toLowerCase())
    if (!citados.some((c) => nomes.includes(c))) continue
    const c = conversa(m.conversaId)
    itens.push({
      chave: `mn:${m.id}`,
      tipo: 'mencao',
      titulo: traduz(c?.tipo === 'canal' ? 'inbox.mentionedChannel' : 'inbox.mentioned', {
        name: nomeDe(m.autorTipo, m.autorId),
        channel: c?.nome ?? '',
      }),
      texto: cortaNumaLinha(m.texto),
      em: m.criadoEm,
      agenteId: m.autorTipo === 'agente' ? m.autorId : null,
      autor: nomeDe(m.autorTipo, m.autorId),
      alvo: { tela: 'conversa', conversaId: m.conversaId, threadId: m.threadId },
      pendente: false,
      ...(ondeDe(m.conversaId) ? { onde: ondeDe(m.conversaId) } : {}),
    })
  }

  for (const e of d.execucoes) {
    if (e.estado !== 'failed' || e.atualizadoEm < d.desde) continue
    const detalhe = detalheDoErro(e)
    itens.push({
      chave: `fl:${e.id}`,
      tipo: 'falha',
      titulo: traduz('inbox.failedToFinish', { name: agente(e.agenteId)?.nome ?? traduz('inbox.anAgent') }),
      texto: cortaNumaLinha(`${e.titulo}${e.erro ? `: ${erroAntigoLegivel(e.erro)}` : ''}`),
      em: e.atualizadoEm,
      agenteId: e.agenteId,
      autor: agente(e.agenteId)?.nome ?? traduz('inbox.agent'),
      alvo: e.conversaId
        ? { tela: 'conversa', conversaId: e.conversaId, threadId: e.threadId }
        : { tela: 'tarefa', tarefaId: e.tarefaId ?? '' },
      pendente: false,
      ...(e.erroConta ? { erroConta: e.erroConta } : {}),
      ...(detalhe ? { detalhe } : {}),
    })
  }

  for (const en of d.entregas) {
    if (en.criadoEm < d.desde) continue
    itens.push({
      chave: `en:${en.id}`,
      tipo: 'entrega',
      titulo: en.titulo,
      texto: traduz('inbox.delivered', {
        name: agente(en.agenteId)?.nome ?? traduz('inbox.anAgent'),
        format: en.formato.toUpperCase(),
      }),
      em: en.criadoEm,
      agenteId: en.agenteId,
      autor: agente(en.agenteId)?.nome ?? traduz('inbox.agent'),
      alvo: { tela: 'entrega', entregaId: en.id },
      pendente: false,
    })
  }

  for (const p of d.paginas) {
    if (p.editorTipo !== 'agente' || p.atualizadoEm < d.desde) continue
    const nome = agente(p.editorId)?.nome ?? traduz('inbox.anAgent')
    itens.push({
      chave: `wk:${p.id}:${p.atualizadoEm}`,
      tipo: 'wiki',
      titulo: p.titulo,
      texto: traduz(p.criadoEm === p.atualizadoEm ? 'inbox.wikiCreated' : 'inbox.wikiUpdated', {
        name: nome,
      }),
      em: p.atualizadoEm,
      agenteId: p.editorId,
      autor: nome,
      alvo: { tela: 'wiki', paginaId: p.id },
      pendente: false,
    })
  }

  for (const p of d.verificacoesParadas ?? []) {
    if (!(p.estado in SEM_VERIFICADOR) || p.atualizadoEm < d.desde) continue
    itens.push({
      chave: `vf:${p.id}`,
      tipo: 'verificacao',
      titulo: traduz('inbox.noVerifier.title', { number: p.numero, repo: p.repositorio }),
      texto: traduz(SEM_VERIFICADOR[p.estado] ?? ''),
      em: p.atualizadoEm,
      agenteId: p.autorId,
      autor: agente(p.autorId)?.nome ?? traduz('inbox.agent'),
      alvo: { tela: 'operacao' },
      pendente: true,
    })
  }

  for (const a of d.avisosServidor ?? []) {
    itens.push({
      ...a,
      tipo: 'servidor',
      agenteId: null,
      autor: traduz('inbox.server'),
      alvo: { tela: 'servidor' },
      pendente: true,
    })
  }

  return itens.sort((a, b) => Number(b.pendente) - Number(a.pendente) || b.em - a.em)
}

export type EstadoSaude = 'ok' | 'atencao' | 'problema'

export interface LinhaSaude {
  id: 'versao' | 'atualizacao' | 'copia' | 'https' | 'disco' | `maquina:${string}`
  titulo: string
  detalhe: string
  estado: EstadoSaude
  acao: { id: 'copiar' | 'atualizar' | 'https' | 'liberar-disco' | 'ver-maquina'; rotulo: string } | null
}

export interface SaudeServidor {
  geradoEm: number
  estado: EstadoSaude
  linhas: LinhaSaude[]
}
