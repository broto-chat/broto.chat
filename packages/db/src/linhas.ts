import { createHash } from 'node:crypto'
import {
  ACESSOS_PADRAO,
  type AcaoDeReuniao,
  type Agente,
  AJUSTES_PADRAO,
  type AjustesWorkspace,
  type Aprovacao,
  type AudioDeReuniao,
  type CargoTime,
  type ComentarioTarefa,
  type Conexao,
  type ContaIa,
  type Conversa,
  cargoEmIngles,
  type Delegacao,
  type Efeito,
  type Entrega,
  type EstadoAgente,
  type EstadoContaIa,
  type EstadoDelegacao,
  type EstadoExecucao,
  type EstadoTarefa,
  type Evento,
  type EventoEntrada,
  type ExcecaoCanal,
  type Execucao,
  type Habilidade,
  type Id,
  type Integracao,
  type ItemCofre,
  type ItemGestao,
  type ItemPlano,
  type LadoDaFala,
  LIMITES_PADRAO,
  type LugarDecisao,
  type Maquina,
  type Memoria,
  type Mensagem,
  type MensagemAgendada,
  type MetodoDecisao,
  type ModoResposta,
  type Mudanca,
  type PaginaWiki,
  type Parte,
  type Passo,
  type Permissao,
  type Prioridade,
  type Proposta,
  type ProvaTarefa,
  type Provedor,
  parteEmIngles,
  politicaDe,
  politicaWorkspaceDe,
  QUEM_FALA_PADRAO,
  type QuemFala,
  type RegistroProgresso,
  type Reuniao,
  type Rotina,
  type RuntimeLocal,
  type Setor,
  SSO_PADRAO,
  type Tarefa,
  type TrechoReuniao,
  textoEmIngles,
  type UsoDeConexao,
  type Vigia,
  vocabularioEmIngles,
  type Workspace,
} from '@broto/tipos'

export type Linha = Record<string, unknown>

export function novoId(): Id {
  const t = Date.now().toString(36).padStart(9, '0')
  const r = crypto.getRandomValues(new Uint8Array(6))
  return t + Array.from(r, (b) => (b % 36).toString(36)).join('')
}

export const ORDEM_DA_FILA = `CASE
  WHEN e.conversation_id IS NOT NULL AND e.task_id IS NULL AND e.routine_id IS NULL AND e.background = 0 THEN 0
  WHEN e.task_id IS NOT NULL THEN 1
  ELSE 2 END, e.created_at`
export const json = <T>(v: unknown, padrao: T): T => {
  if (typeof v !== 'string' || v === '') return padrao
  try {
    return JSON.parse(v) as T
  } catch {
    return padrao
  }
}
export const s = (v: unknown) => (v == null ? '' : String(v))
export const n = (v: unknown) => (v == null ? 0 : Number(v))
export const ou = <T>(v: unknown) => (v == null ? null : (v as T))

export const paraWorkspace = (l: Linha): Workspace => ({
  id: s(l.id),
  nome: s(l.name),
  criadoEm: n(l.created_at),
  ajustes: (() => {
    const cru = json<Partial<AjustesWorkspace> & { aprovacoes?: 'arriscado' | 'escrita' | 'nada' }>(
      l.settings,
      {},
    )
    const { aprovacoes: antigo, ...resto } = cru
    const a = { ...AJUSTES_PADRAO, ...resto }
    return {
      ...a,
      limites: {
        ...LIMITES_PADRAO,
        ...a.limites,
        porCargo: Object.fromEntries(
          Object.entries({ ...LIMITES_PADRAO.porCargo, ...a.limites?.porCargo }).map(([k, v]) => [
            cargoEmIngles(k),
            v,
          ]),
        ),
      },
      autonomia: politicaWorkspaceDe(cru.autonomia, antigo),
      sso: {
        ...SSO_PADRAO,
        ...(cru.sso ?? {}),
        cargoPadrao: cargoEmIngles(cru.sso?.cargoPadrao ?? SSO_PADRAO.cargoPadrao) as 'admin' | 'member',
      },
    }
  })(),
})

export const paraSetor = (l: Linha): Setor => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  nome: s(l.name),
  cor: s(l.color),
  responsavelId: ou(l.owner_id),
  substitutoId: ou(l.substitute_id),
  supervisorId: ou(l.supervisor_id),
  autonomia: politicaDe(json(l.autonomy, null)),
  ordem: n(l.sort_order),
  criadoEm: n(l.created_at),
})

export const paraCargoTime = (l: Linha): CargoTime => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  nome: s(l.name),
  cor: s(l.color),
  descricao: s(l.description),
  permissoes: json<Permissao[]>(l.permissions, []),
  criadoEm: n(l.created_at),
})

export const paraAgente = (l: Linha): Agente => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  nome: s(l.name),
  funcao: s(l.job_title),
  cor: s(l.color),
  expressao: s(l.expression) || 'neutre',
  instrucoes: s(l.instructions),
  provedor: s(l.provider) as Agente['provedor'],
  modelo: textoEmIngles('agents.model', s(l.model)),
  esforco: s(l.effort) as Agente['esforco'],
  reserva: (() => {
    const r = json<Agente['reserva']>(l.fallback, null)
    return r ? { ...r, modelo: textoEmIngles('agents.model', r.modelo) } : r
  })(),
  acessos: { ...ACESSOS_PADRAO, ...json(l.access, {}) },
  sempreAprovado: json(l.always_approved, []),
  autonomia: politicaDe(json(l.autonomy, null)),
  estado: s(l.state) as EstadoAgente,
  estadoDesde: n(l.state_since),
  atividade: s(l.activity),
  responsavelId: ou(l.owner_id),
  setorId: ou(l.department_id),
  respondeA: ou(l.replies_to),
  quemFala: (() => {
    const q = { ...QUEM_FALA_PADRAO, ...json<Partial<QuemFala>>(l.who_speaks, {}) }
    return { ...q, cargos: q.cargos.map(cargoEmIngles) }
  })(),
  criadoPor: ou(l.created_by),
  maquinaId: ou(l.machine_id),
  pausado: Boolean(l.paused),
  somenteLocal: Boolean(l.local_only),
  modeloReserva: json<Agente['modeloReserva']>(l.fallback_model, []).map((r) => ({
    ...r,
    modelo: textoEmIngles('agents.model', r.modelo),
  })),
  contaIaId: ou(l.ai_account_id),
  politicaTroca: (l.switch_policy as Agente['politicaTroca']) ?? 'perguntar',
  limiteMensal: l.monthly_limit === null || l.monthly_limit === undefined ? null : Number(l.monthly_limit),
  limiteExecucoes: l.run_limit === null || l.run_limit === undefined ? null : Number(l.run_limit),
  sitesLiberados: json<string[] | null>(l.allowed_sites, null),
  chapeu: s(l.hat) || 'nenhum',
  arquivado: Boolean(l.archived),
  criadoEm: n(l.created_at),
})

export const paraConversa = (l: Linha): Conversa => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  tipo: s(l.type) as Conversa['tipo'],
  nome: s(l.name),
  descricao: s(l.description),
  agenteId: ou(l.agent_id),
  permissoes: json<ExcecaoCanal[]>(l.permissions, []).map((e) => ({ ...e, alvo: cargoEmIngles(e.alvo) })),
  arquivada: Boolean(l.archived),
  ...(l.quick ? { rapida: true } : {}),
  respostas: json<Record<Id, ModoResposta>>(l.replies, {}),
  criadoEm: n(l.created_at),
  ...(l.nao_lidas !== undefined ? { naoLidas: n(l.nao_lidas) } : {}),
  ...(l.last_at !== undefined ? { ultimaEm: n(l.last_at) } : {}),
  ...(l.previa_texto !== undefined
    ? {
        previa:
          l.previa_texto === null
            ? null
            : {
                texto: s(l.previa_texto).slice(0, 160),
                autorTipo: s(l.previa_autor_tipo) as Mensagem['autorTipo'],
                autorId: ou(l.previa_autor_id),
              },
      }
    : {}),
})

export const paraMensagem = (l: Linha): Mensagem => ({
  id: s(l.id),
  conversaId: s(l.conversation_id),
  threadId: ou(l.thread_id),
  autorTipo: s(l.author_type) as Mensagem['autorTipo'],
  autorId: ou(l.author_id),
  texto: s(l.text),
  partes: json<Parte[]>(l.parts, []).map(parteEmIngles),
  execucaoId: ou(l.run_id),
  criadoEm: n(l.created_at),
  ...(l.replies !== undefined ? { respostas: n(l.replies) } : {}),
})

export const paraReuniao = (l: Linha): Reuniao => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  pessoaId: s(l.person_id),
  titulo: s(l.title),
  inicio: n(l.started_at),
  fim: l.ended_at === null || l.ended_at === undefined ? null : n(l.ended_at),
  estado: s(l.state) as Reuniao['estado'],
  notas: s(l.notes),
  notasInicio: s(l.initial_notes),
  serie: ou(l.series),
  resumo: ou(l.summary),
  modelo: (ou(l.model) ?? 'general') as Reuniao['modelo'],
  erro: ou(l.error),
  evento: json<Reuniao['evento']>(l.event, null),
  criadaEm: n(l.created_at),
})

export const paraTrecho = (l: Linha): TrechoReuniao => ({
  id: s(l.id),
  reuniaoId: s(l.meeting_id),
  quem: s(l.speaker) as LadoDaFala,
  inicioMs: n(l.start_ms),
  fimMs: n(l.end_ms),
  texto: s(l.text),
})

export const paraAgendada = (l: Linha): MensagemAgendada => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  conversaId: s(l.conversation_id),
  threadId: ou(l.thread_id),
  pessoaId: s(l.person_id),
  texto: s(l.text),
  quando: n(l.send_at),
  estado: s(l.state) as MensagemAgendada['estado'],
  motivo: ou(l.reason),
  mensagemId: ou(l.message_id),
  criadoEm: n(l.created_at),
  enviadaEm: l.sent_at === null || l.sent_at === undefined ? null : n(l.sent_at),
})

export const paraExecucao = (l: Linha): Execucao => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  agenteId: s(l.agent_id),
  conversaId: ou(l.conversation_id),
  threadId: ou(l.thread_id),
  tarefaId: ou(l.task_id),
  rotinaId: ou(l.routine_id),
  pessoaId: ou(l.person_id),
  pedido: s(l.request),
  titulo: s(l.title),
  estado: s(l.state) as EstadoExecucao,
  passos: json<Passo[]>(l.steps, []),
  tokensEntrada: n(l.input_tokens),
  tokensSaida: n(l.output_tokens),
  erro: ou(l.error),
  delegacaoId: ou(l.delegation_id),
  tentativas: n(l.attempts),
  tentarEm: ou(l.retry_at),
  provedor: ou(l.provider) as Provedor | null,
  modelo: ou(l.model),
  contaId: ou(l.account_id),
  ...(n(l.background) ? { segundoPlano: true } : {}),
  criadoEm: n(l.created_at),
  atualizadoEm: n(l.updated_at),
})

export const paraEventoEntrada = (l: Linha): EventoEntrada => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  agenteId: s(l.agent_id),
  tipo: s(l.type) as EventoEntrada['tipo'],
  chave: ou(l.key),
  conversaId: ou(l.conversation_id),
  threadId: ou(l.thread_id),
  pessoaId: ou(l.person_id),
  tarefaId: ou(l.task_id),
  rotinaId: ou(l.routine_id),
  texto: s(l.text),
  titulo: s(l.title),
  estado: s(l.state) as EventoEntrada['estado'],
  execucaoId: ou(l.run_id),
  prontoEm: n(l.ready_at),
  criadoEm: n(l.created_at),
})

export const paraDelegacao = (l: Linha): Delegacao => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  deAgenteId: s(l.from_agent_id),
  paraAgenteId: s(l.to_agent_id),
  origemExecucaoId: s(l.source_run_id),
  chamadaId: s(l.call_id),
  execucaoId: ou(l.run_id),
  conversaId: ou(l.conversation_id),
  pedido: s(l.request),
  contexto: s(l.context),
  espera: Boolean(l.wait),
  estado: s(l.state) as EstadoDelegacao,
  resultado: s(l.result),
  erro: ou(l.error),
  profundidade: n(l.depth),
  cadeia: json<Id[]>(l.chain, []),
  prazoEm: n(l.deadline_at),
  criadoEm: n(l.created_at),
  atualizadoEm: n(l.updated_at),
})

export function versaoDaAprovacao(l: Linha) {
  return createHash('sha256')
    .update(
      JSON.stringify([
        s(l.tool),
        s(l.arguments),
        s(l.title),
        s(l.summary),
        s(l.risk),
        Boolean(l.irreversible),
      ]),
    )
    .digest('hex')
    .slice(0, 16)
}

export const paraAprovacao = (l: Linha): Aprovacao & { chamadaId: string } => ({
  id: s(l.id),
  versao: versaoDaAprovacao(l),
  workspaceId: s(l.workspace_id),
  execucaoId: s(l.run_id),
  agenteId: s(l.agent_id),
  conversaId: ou(l.conversation_id),
  ferramenta: s(l.tool),
  argumentos: json(l.arguments, {}),
  chamadaId: s(l.call_id),
  titulo: s(l.title),
  resumo: s(l.summary),
  risco: s(l.risk) as Aprovacao['risco'],
  motivo: s(l.reason),
  liberavel: l.releasable === undefined ? true : Boolean(l.releasable),
  irreversivel: Boolean(l.irreversible),
  decididaMetodo: l.decided_method ? (s(l.decided_method) as MetodoDecisao) : null,
  segurouMs: l.held_ms == null ? null : Number(l.held_ms),
  estado: s(l.state) as Aprovacao['estado'],
  decididaPor: ou(l.decided_by),
  decididaEm: ou(l.decided_at),
  decididaOnde: l.decided_where ? (s(l.decided_where) as LugarDecisao) : null,
  expiradaEm: l.state === 'expired' && l.decided_at != null ? n(l.decided_at) : null,
  resposta: ou(l.response),
  criadoEm: n(l.created_at),
})

export const paraMudanca = (l: Linha): Mudanca => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  alvoTipo: s(l.target_type) as Mudanca['alvoTipo'],
  alvoId: s(l.target_id),
  alvoNome: s(l.target_name),
  acao: s(l.action) as Mudanca['acao'],
  antes: l.before_data == null ? null : json<Record<string, unknown>>(l.before_data, {}),
  depois: json<Record<string, unknown>>(l.after_data, {}),
  autorTipo: s(l.author_type) as Mudanca['autorTipo'],
  autorId: ou(l.author_id),
  emNomeDe: ou(l.on_behalf_of),
  execucaoId: ou(l.run_id),
  propostaId: ou(l.proposal_id),
  motivo: s(l.reason),
  desfeitaEm: l.undone_at == null ? null : n(l.undone_at),
  desfeitaPor: ou(l.undone_by),
  criadoEm: n(l.created_at),
})

export const paraProposta = (l: Linha): Proposta => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  agenteId: s(l.agent_id),
  execucaoId: ou(l.run_id),
  conversaId: ou(l.conversation_id),
  titulo: s(l.title),
  porque: s(l.why),
  itens: json<ItemGestao[]>(l.items, []),
  estado: s(l.state) as Proposta['estado'],
  decididaPor: ou(l.decided_by),
  decididaEm: l.decided_at == null ? null : n(l.decided_at),
  erro: ou(l.error),
  criadoEm: n(l.created_at),
})

export const paraEfeito = (l: Linha): Efeito => ({
  id: s(l.id),
  execucaoId: s(l.run_id),
  chamadaId: s(l.call_id),
  ferramenta: s(l.tool),
  estado: s(l.state) as Efeito['estado'],
  resultado: s(l.result),
  criadoEm: n(l.created_at),
  atualizadoEm: n(l.updated_at),
})

export const DIA_MS = 86_400_000

export const paraUsoDeConexao = (l: Linha): UsoDeConexao => ({
  id: s(l.id),
  conexaoId: s(l.connection_id),
  ferramenta: s(l.tool),
  titulo: s(l.title),
  agenteId: s(l.agent_id),
  execucaoId: s(l.run_id),
  conversaId: l.conversation_id == null ? null : s(l.conversation_id),
  nivel: s(l.level) === 'escrever' ? 'escrever' : 'ler',
  ok: n(l.ok) === 1,
  erro: l.error == null ? null : s(l.error),
  duracaoMs: n(l.duration_ms),
  em: n(l.at),
})

export const paraAcao = (l: Linha): AcaoDeReuniao => ({
  id: s(l.id),
  reuniaoId: s(l.meeting_id),
  texto: s(l.text),
  dono: l.owner == null ? null : s(l.owner),
  prazo: l.due == null ? null : s(l.due),
  feita: n(l.done) === 1,
  tarefaId: l.task_id == null ? null : s(l.task_id),
  criadaEm: n(l.created_at),
})

export const paraAudioDeReuniao = (l: Linha): AudioDeReuniao => ({
  id: s(l.id),
  reuniaoId: s(l.meeting_id),
  quem: s(l.speaker) === 'eu' ? 'eu' : 'outros',
  inicioMs: n(l.start_ms),
  fimMs: n(l.end_ms),
  tipo: s(l.type),
  estado: s(l.state) as AudioDeReuniao['estado'],
  tentativas: n(l.attempts),
  erro: l.error == null ? null : s(l.error),
  criadoEm: n(l.created_at),
})

export const paraTarefa = (l: Linha): Tarefa => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  numero: n(l.number),
  titulo: s(l.title),
  descricao: s(l.description),
  estado: s(l.state) as EstadoTarefa,
  agenteId: ou(l.agent_id),
  criadaPor: ou(l.created_by),
  conversaId: ou(l.conversation_id),
  prazo: l.due === null || l.due === undefined ? null : n(l.due),
  prioridade: (s(l.priority) || 'normal') as Prioridade,
  arquivada: Boolean(l.archived),
  comentarios: json<ComentarioTarefa[]>(l.comments, []).map((c) => ({
    ...c,
    autorTipo: textoEmIngles('messages.author_type', c.autorTipo) as ComentarioTarefa['autorTipo'],
  })),
  plano: json<ItemPlano[]>(l.plan, []),
  progresso: json<RegistroProgresso[]>(l.progress, []),
  provas: json<ProvaTarefa[]>(l.proofs, []),
  continuar: l.keep_going === undefined ? true : Boolean(l.keep_going),
  voltas: l.rounds === undefined ? 0 : n(l.rounds),
  criadoEm: n(l.created_at),
  atualizadoEm: n(l.updated_at),
})

export const hashDoGatilho = (token: string) => createHash('sha256').update(token).digest('hex')

export const paraRotina = (l: Linha): Rotina => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  agenteId: s(l.agent_id),
  nome: s(l.name),
  quando: s(l.schedule),
  instrucao: s(l.instruction),
  conversaId: ou(l.conversation_id),
  ativa: Boolean(l.active),
  proximaEm: ou(l.next_at),
  ultimaEm: ou(l.last_at),
  ultimoEstado: ou(l.last_state),
  gatilho: (s(l.trigger_type) || 'schedule') as Rotina['gatilho'],
  token: null,
  temEndereco: ou(l.token_hash) !== null,
  criadoEm: n(l.created_at),
})

export const paraEntrega = (l: Linha): Entrega => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  agenteId: s(l.agent_id),
  execucaoId: ou(l.run_id),
  titulo: s(l.title),
  formato: s(l.format),
  caminho: s(l.path),
  tamanho: n(l.size),
  fixada: Boolean(l.pinned),
  criadoEm: n(l.created_at),
})

export const paraConexao = (l: Linha): Conexao => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  app: s(l.app),
  nome: s(l.name),
  slug: s(l.slug),
  transporte: s(l.transport) as Conexao['transporte'],
  url: s(l.url),
  args: json(l.args, []),
  autenticacao: s(l.authentication) as Conexao['autenticacao'],
  estado: s(l.state) as Conexao['estado'],
  erro: ou(l.error),
  ferramentas: json(l.tools, []),
  cabecalhos: json(l.headers, []),
  criadoEm: n(l.created_at),
  atualizadoEm: n(l.updated_at),
})

export const paraMemoria = (l: Linha): Memoria => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  agenteId: s(l.agent_id),
  texto: s(l.text),
  origem: s(l.source) as Memoria['origem'],
  estado: s(l.state) as Memoria['estado'],
  criadoEm: n(l.created_at),
})

export const paraHabilidade = (l: Linha): Habilidade => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  agenteId: ou(l.agent_id),
  nome: s(l.name),
  titulo: s(l.title),
  descricao: s(l.description),
  instrucao: s(l.instruction),
  estado: s(l.state) === 'proposed' ? 'proposed' : 'active',
  versao: n(l.version) || 1,
  usos: n(l.uses),
  criadoEm: n(l.created_at),
  atualizadoEm: n(l.updated_at),
})

export const paraPagina = (l: Linha): PaginaWiki => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  slug: s(l.slug),
  titulo: s(l.title),
  corpo: s(l.body),
  autorTipo: s(l.author_type) as PaginaWiki['autorTipo'],
  autorId: ou(l.author_id),
  editorTipo: s(l.editor_type) as PaginaWiki['editorTipo'],
  editorId: ou(l.editor_id),
  fixada: Boolean(l.pinned),
  sempre: Boolean(l.always),
  tipo: s(l.type) || 'nota',
  resumo: s(l.summary),
  tags: json<string[]>(l.tags, []),
  setorId: ou(l.department_id),
  estado: (s(l.state) || 'active') as PaginaWiki['estado'],
  revisadaEm: n(l.reviewed_at),
  proposta: json<PaginaWiki['proposta']>(l.proposal, null),
  criadoEm: n(l.created_at),
  atualizadoEm: n(l.updated_at),
})

export const paraMaquina = (l: Linha): Maquina => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  nome: s(l.name),
  tipo: s(l.type) as Maquina['tipo'],
  estado: s(l.state) as Maquina['estado'],
  sistema: json<Maquina['sistema']>(l.os, null),
  ultimoSinal: l.last_signal === null ? null : n(l.last_signal),
  saiuSemAviso: n(l.left_without_notice) === 1,
  erro: ou(l.error),
  nuvem: json<Maquina['nuvem']>(l.cloud, null),
  criadoEm: n(l.created_at),
})

export const paraIntegracao = (l: Linha): Integracao => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  nome: s(l.name),
  descricao: s(l.description),
  canais: json(l.channels, []),
  prefixo: s(l.prefix),
  criadoPor: ou(l.created_by),
  criadoEm: n(l.created_at),
  usadaEm: l.used_at == null ? null : n(l.used_at),
  revogadaEm: l.revoked_at == null ? null : n(l.revoked_at),
})

export const paraContaIa = (l: Linha): ContaIa => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  provedor: s(l.provider) as ContaIa['provedor'],
  apelido: s(l.nickname),
  email: s(l.email),
  plano: s(l.plan),
  ordem: n(l.sort_order),
  estado: s(l.state) as EstadoContaIa,
  limiteAte: l.limit_until == null ? null : n(l.limit_until),
  ultimos4: s(l.last4),
  ...(s(l.base_url)
    ? { runtime: s(l.runtime) as RuntimeLocal | '', enderecoBase: s(l.base_url), modelo: s(l.model) }
    : {}),
  criadoPor: l.created_by == null ? null : s(l.created_by),
  criadoEm: n(l.created_at),
  atualizadoEm: n(l.updated_at),
  removidaEm: l.removed_at == null ? null : n(l.removed_at),
  motivo: l.reason == null ? null : s(l.reason),
})

export const paraItemCofre = (l: Linha): ItemCofre => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  tipo: s(l.type) as ItemCofre['tipo'],
  nome: s(l.name),
  site: s(l.site),
  usuario: s(l.username),
  descricao: s(l.description),
  agentes: json<string[] | null>(l.agents, null),
  criadoPor: ou(l.created_by),
  criadoEm: n(l.created_at),
  atualizadoEm: n(l.updated_at),
  usadoEm: l.used_at === null ? null : n(l.used_at),
  expiraEm: l.expires_at === null || l.expires_at === undefined ? null : n(l.expires_at),
})

export const paraEvento = (l: Linha): Evento => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  tipo: s(l.type),
  atorTipo: s(l.actor_type) as Evento['atorTipo'],
  atorId: ou(l.actor_id),
  iniciador: (ou(l.initiator) ?? 'nao_registrado') as Evento['iniciador'],
  iniciadorId: ou(l.initiator_id),
  resumo: s(l.summary),
  dados: json(l.data, {}),
  criadoEm: n(l.created_at),
})

export const paraVigia = (l: Record<string, unknown>): Vigia => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  agenteId: s(l.agent_id),
  conversaId: ou(l.conversation_id),
  threadId: ou(l.thread_id),
  pessoaId: ou(l.person_id),
  tipo: s(l.type) as Vigia['tipo'],
  alvo: (() => {
    const a = json<Record<string, unknown>>(l.target, {})
    return typeof a.condicao === 'string'
      ? { ...a, condicao: vocabularioEmIngles('watchCondition', a.condicao) }
      : a
  })(),
  motivo: s(l.reason),
  estado: s(l.state) as Vigia['estado'],
  proximaEm: n(l.next_at),
  expiraEm: n(l.expires_at),
  criadoEm: n(l.created_at),
  disparouEm: l.fired_at == null ? null : n(l.fired_at),
})
