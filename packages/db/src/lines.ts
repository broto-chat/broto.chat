import { createHash } from 'node:crypto'
import {
  type AccountFailure,
  type Agent,
  type AgentState,
  type AiAccount,
  type AiAccountState,
  type Approval,
  type BrotoEvent,
  type ChannelException,
  type Connection,
  type ConnectionUsage,
  type Conversation,
  DEFAULT_ACCESSES,
  DEFAULT_LIMITS,
  DEFAULT_SETTINGS,
  DEFAULT_SPEECH_WHO,
  DEFAULT_SSO,
  type DecisionMethod,
  type DecisionPlace,
  type Delegation,
  type DelegationState,
  type Delivery,
  type Department,
  type Effect,
  englishAccesses,
  englishChangeData,
  englishEventData,
  englishItem,
  englishPart,
  englishRole,
  englishSteps,
  englishText,
  englishTool,
  englishToolList,
  englishVocabulary,
  englishWatcherTarget,
  type Id,
  type InputEventRecord,
  type Integration,
  type Machine,
  type ManagementChange,
  type ManagementItem,
  type Meeting,
  type MeetingAction,
  type MeetingAudio,
  type MeetingSnippet,
  type Memory,
  type Message,
  type Part,
  type Permission,
  type Priority,
  type ProgressRecord,
  type Proposal,
  type Provider,
  policyOf,
  type ResponseMode,
  type Routine,
  type Run,
  type RunState,
  type RuntimeLocal,
  type ScheduledMessage,
  type Skill,
  type SpeechSide,
  type Step,
  type Task,
  type TaskComment,
  type TaskPlanItem,
  type TaskProof,
  type TaskState,
  type TeamRole,
  type VaultItem,
  type Watcher,
  type WhoSpeaks,
  type WikiPage,
  type Workspace,
  type WorkspaceSettings,
  workspacePolicyOf,
} from '@broto/types'

export type Line = Record<string, unknown>

export function newId(): Id {
  const t = Date.now().toString(36).padStart(9, '0')
  const r = crypto.getRandomValues(new Uint8Array(6))
  return t + Array.from(r, (b) => (b % 36).toString(36)).join('')
}

export const QUEUE_ORDER = `CASE
  WHEN e.conversation_id IS NOT NULL AND e.task_id IS NULL AND e.routine_id IS NULL AND e.background = 0 THEN 0
  WHEN e.task_id IS NOT NULL THEN 1
  ELSE 2 END, e.created_at`
export const json = <T>(v: unknown, defaultValue: T): T => {
  if (typeof v !== 'string' || v === '') return defaultValue
  try {
    return JSON.parse(v) as T
  } catch {
    return defaultValue
  }
}
export const s = (v: unknown) => (v == null ? '' : String(v))
export const n = (v: unknown) => (v == null ? 0 : Number(v))
export const or = <T>(v: unknown) => (v == null ? null : (v as T))

export const toWorkspace = (l: Line): Workspace => ({
  id: s(l.id),
  nome: s(l.name),
  criadoEm: n(l.created_at),
  ajustes: (() => {
    const rawText = json<Partial<WorkspaceSettings> & { aprovacoes?: 'arriscado' | 'escrita' | 'nada' }>(
      l.settings,
      {},
    )
    const { aprovacoes: old, ...resto } = rawText
    const a = { ...DEFAULT_SETTINGS, ...resto }
    return {
      ...a,
      limites: {
        ...DEFAULT_LIMITS,
        ...a.limites,
        porCargo: Object.fromEntries(
          Object.entries({ ...DEFAULT_LIMITS.porCargo, ...a.limites?.porCargo }).map(([k, v]) => [
            englishRole(k),
            v,
          ]),
        ),
      },
      autonomia: workspacePolicyOf(rawText.autonomia, old),
      sso: {
        ...DEFAULT_SSO,
        ...(rawText.sso ?? {}),
        cargoPadrao: englishRole(rawText.sso?.cargoPadrao ?? DEFAULT_SSO.cargoPadrao) as 'admin' | 'member',
      },
    }
  })(),
})

export const toDepartment = (l: Line): Department => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  nome: s(l.name),
  cor: s(l.color),
  responsavelId: or(l.owner_id),
  substitutoId: or(l.substitute_id),
  supervisorId: or(l.supervisor_id),
  autonomia: policyOf(json(l.autonomy, null)),
  ordem: n(l.sort_order),
  criadoEm: n(l.created_at),
})

export const toTeamRole = (l: Line): TeamRole => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  nome: s(l.name),
  cor: s(l.color),
  descricao: s(l.description),
  permissoes: json<Permission[]>(l.permissions, []),
  criadoEm: n(l.created_at),
})

export const toAgent = (l: Line): Agent => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  nome: s(l.name),
  funcao: s(l.job_title),
  cor: s(l.color),
  expressao: s(l.expression) || 'neutre',
  instrucoes: s(l.instructions),
  provedor: s(l.provider) as Agent['provedor'],
  modelo: englishText('agents.model', s(l.model)),
  esforco: englishText('agents.effort', s(l.effort)) as Agent['esforco'],
  reserva: (() => {
    const r = json<Agent['reserva']>(l.fallback, null)
    return r ? { ...r, modelo: englishText('agents.model', r.modelo) } : r
  })(),
  acessos: { ...DEFAULT_ACCESSES, ...englishAccesses(json(l.access, {})) },
  sempreAprovado: englishToolList(json<string[]>(l.always_approved, [])),
  autonomia: policyOf(json(l.autonomy, null)),
  estado: s(l.state) as AgentState,
  estadoDesde: n(l.state_since),
  atividade: s(l.activity),
  responsavelId: or(l.owner_id),
  setorId: or(l.department_id),
  respondeA: or(l.replies_to),
  quemFala: (() => {
    const q = { ...DEFAULT_SPEECH_WHO, ...json<Partial<WhoSpeaks>>(l.who_speaks, {}) }
    return { ...q, cargos: q.cargos.map(englishRole) }
  })(),
  criadoPor: or(l.created_by),
  maquinaId: or(l.machine_id),
  pausado: Boolean(l.paused),
  somenteLocal: Boolean(l.local_only),
  modeloReserva: json<Agent['modeloReserva']>(l.fallback_model, []).map((r) => ({
    ...r,
    modelo: englishText('agents.model', r.modelo),
  })),
  contaIaId: or(l.ai_account_id),
  politicaTroca: (l.switch_policy as Agent['politicaTroca']) ?? 'perguntar',
  limiteMensal: l.monthly_limit === null || l.monthly_limit === undefined ? null : Number(l.monthly_limit),
  limiteExecucoes: l.run_limit === null || l.run_limit === undefined ? null : Number(l.run_limit),
  sitesLiberados: json<string[] | null>(l.allowed_sites, null),
  chapeu: s(l.hat) || 'nenhum',
  arquivado: Boolean(l.archived),
  criadoEm: n(l.created_at),
})

export const toConversation = (l: Line): Conversation => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  tipo: s(l.type) as Conversation['tipo'],
  nome: s(l.name),
  descricao: s(l.description),
  agenteId: or(l.agent_id),
  permissoes: json<ChannelException[]>(l.permissions, []).map((e) => ({ ...e, alvo: englishRole(e.alvo) })),
  arquivada: Boolean(l.archived),
  ...(l.quick ? { rapida: true } : {}),
  respostas: json<Record<Id, ResponseMode>>(l.replies, {}),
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
                autorTipo: s(l.previa_autor_tipo) as Message['autorTipo'],
                autorId: or(l.previa_autor_id),
              },
      }
    : {}),
})

export const toMessage = (l: Line): Message => ({
  id: s(l.id),
  conversaId: s(l.conversation_id),
  threadId: or(l.thread_id),
  autorTipo: s(l.author_type) as Message['autorTipo'],
  autorId: or(l.author_id),
  texto: s(l.text),
  partes: json<Part[]>(l.parts, []).map(englishPart),
  execucaoId: or(l.run_id),
  criadoEm: n(l.created_at),
  ...(l.replies !== undefined ? { respostas: n(l.replies) } : {}),
})

export const toMeeting = (l: Line): Meeting => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  pessoaId: s(l.person_id),
  titulo: s(l.title),
  inicio: n(l.started_at),
  fim: l.ended_at === null || l.ended_at === undefined ? null : n(l.ended_at),
  estado: s(l.state) as Meeting['estado'],
  notas: s(l.notes),
  notasInicio: s(l.initial_notes),
  serie: or(l.series),
  resumo: or(l.summary),
  modelo: (or(l.model) ?? 'general') as Meeting['modelo'],
  erro: or(l.error),
  evento: json<Meeting['evento']>(l.event, null),
  criadaEm: n(l.created_at),
})

export const toSnippet = (l: Line): MeetingSnippet => ({
  id: s(l.id),
  reuniaoId: s(l.meeting_id),
  quem: s(l.speaker) as SpeechSide,
  inicioMs: n(l.start_ms),
  fimMs: n(l.end_ms),
  texto: s(l.text),
})

export const toScheduled = (l: Line): ScheduledMessage => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  conversaId: s(l.conversation_id),
  threadId: or(l.thread_id),
  pessoaId: s(l.person_id),
  texto: s(l.text),
  quando: n(l.send_at),
  estado: s(l.state) as ScheduledMessage['estado'],
  motivo: or(l.reason),
  mensagemId: or(l.message_id),
  criadoEm: n(l.created_at),
  enviadaEm: l.sent_at === null || l.sent_at === undefined ? null : n(l.sent_at),
})

export const toRun = (l: Line): Run => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  agenteId: s(l.agent_id),
  conversaId: or(l.conversation_id),
  threadId: or(l.thread_id),
  tarefaId: or(l.task_id),
  rotinaId: or(l.routine_id),
  pessoaId: or(l.person_id),
  pedido: s(l.request),
  titulo: s(l.title),
  estado: s(l.state) as RunState,
  passos: englishSteps(json<Step[]>(l.steps, [])),
  tokensEntrada: n(l.input_tokens),
  tokensSaida: n(l.output_tokens),
  erro: or(l.error),
  ...(l.account_failure
    ? { accountFailure: json<AccountFailure | undefined>(l.account_failure, undefined) }
    : {}),
  delegacaoId: or(l.delegation_id),
  tentativas: n(l.attempts),
  tentarEm: or(l.retry_at),
  provedor: or(l.provider) as Provider | null,
  modelo: or(l.model),
  contaId: or(l.account_id),
  ...(n(l.background) ? { segundoPlano: true } : {}),
  ...(n(l.outside_origin) ? { outsideOrigin: true } : {}),
  criadoEm: n(l.created_at),
  atualizadoEm: n(l.updated_at),
})

export const toInputEvent = (l: Line): InputEventRecord => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  agenteId: s(l.agent_id),
  tipo: s(l.type) as InputEventRecord['tipo'],
  chave: or(l.key),
  conversaId: or(l.conversation_id),
  threadId: or(l.thread_id),
  pessoaId: or(l.person_id),
  tarefaId: or(l.task_id),
  rotinaId: or(l.routine_id),
  texto: s(l.text),
  titulo: s(l.title),
  estado: s(l.state) as InputEventRecord['estado'],
  execucaoId: or(l.run_id),
  ...(n(l.outside_origin) ? { outsideOrigin: true } : {}),
  prontoEm: n(l.ready_at),
  criadoEm: n(l.created_at),
})

export const toDelegation = (l: Line): Delegation => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  deAgenteId: s(l.from_agent_id),
  paraAgenteId: s(l.to_agent_id),
  origemExecucaoId: s(l.source_run_id),
  chamadaId: s(l.call_id),
  execucaoId: or(l.run_id),
  conversaId: or(l.conversation_id),
  pedido: s(l.request),
  contexto: s(l.context),
  espera: Boolean(l.wait),
  estado: s(l.state) as DelegationState,
  resultado: s(l.result),
  erro: or(l.error),
  profundidade: n(l.depth),
  cadeia: json<Id[]>(l.chain, []),
  prazoEm: n(l.deadline_at),
  criadoEm: n(l.created_at),
  atualizadoEm: n(l.updated_at),
})

export function approvalVersion(l: Line) {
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

export const toApproval = (l: Line): Approval & { chamadaId: string } => ({
  id: s(l.id),
  versao: approvalVersion(l),
  workspaceId: s(l.workspace_id),
  execucaoId: s(l.run_id),
  agenteId: s(l.agent_id),
  conversaId: or(l.conversation_id),
  ferramenta: englishTool(s(l.tool)),
  argumentos: json(l.arguments, {}),
  chamadaId: s(l.call_id),
  titulo: s(l.title),
  resumo: s(l.summary),
  risco: s(l.risk) as Approval['risco'],
  motivo: s(l.reason),
  liberavel: l.releasable === undefined ? true : Boolean(l.releasable),
  irreversivel: Boolean(l.irreversible),
  decididaMetodo: l.decided_method ? (s(l.decided_method) as DecisionMethod) : null,
  segurouMs: l.held_ms == null ? null : Number(l.held_ms),
  estado: s(l.state) as Approval['estado'],
  decididaPor: or(l.decided_by),
  decididaEm: or(l.decided_at),
  decididaOnde: l.decided_where ? (s(l.decided_where) as DecisionPlace) : null,
  expiradaEm: l.state === 'expired' && l.decided_at != null ? n(l.decided_at) : null,
  resposta: or(l.response),
  criadoEm: n(l.created_at),
})

const changeData = (l: Line, raw: unknown) =>
  englishChangeData(s(l.target_type) as ManagementChange['alvoTipo'], json<Record<string, unknown>>(raw, {}))

export const toChange = (l: Line): ManagementChange => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  alvoTipo: s(l.target_type) as ManagementChange['alvoTipo'],
  alvoId: s(l.target_id),
  alvoNome: s(l.target_name),
  acao: s(l.action) as ManagementChange['acao'],
  antes: l.before_data == null ? null : changeData(l, l.before_data),
  depois: changeData(l, l.after_data),
  autorTipo: s(l.author_type) as ManagementChange['autorTipo'],
  autorId: or(l.author_id),
  emNomeDe: or(l.on_behalf_of),
  execucaoId: or(l.run_id),
  propostaId: or(l.proposal_id),
  motivo: s(l.reason),
  desfeitaEm: l.undone_at == null ? null : n(l.undone_at),
  desfeitaPor: or(l.undone_by),
  criadoEm: n(l.created_at),
})

export const toProposal = (l: Line): Proposal => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  agenteId: s(l.agent_id),
  execucaoId: or(l.run_id),
  conversaId: or(l.conversation_id),
  titulo: s(l.title),
  porque: s(l.why),
  itens: json<ManagementItem[]>(l.items, []).map(englishItem),
  estado: s(l.state) as Proposal['estado'],
  decididaPor: or(l.decided_by),
  decididaEm: l.decided_at == null ? null : n(l.decided_at),
  erro: or(l.error),
  criadoEm: n(l.created_at),
})

export const toEffect = (l: Line): Effect => ({
  id: s(l.id),
  execucaoId: s(l.run_id),
  chamadaId: s(l.call_id),
  ferramenta: englishTool(s(l.tool)),
  estado: s(l.state) as Effect['estado'],
  resultado: s(l.result),
  criadoEm: n(l.created_at),
  atualizadoEm: n(l.updated_at),
})

export const DAY_MS = 86_400_000

export const toConnectionUsage = (l: Line): ConnectionUsage => ({
  id: s(l.id),
  conexaoId: s(l.connection_id),
  ferramenta: s(l.tool),
  titulo: s(l.title),
  agenteId: s(l.agent_id),
  execucaoId: s(l.run_id),
  conversaId: l.conversation_id == null ? null : s(l.conversation_id),
  nivel: englishText('connection_uses.level', s(l.level)) === 'write' ? 'write' : 'read',
  ok: n(l.ok) === 1,
  erro: l.error == null ? null : s(l.error),
  duracaoMs: n(l.duration_ms),
  em: n(l.at),
})

export const toAction = (l: Line): MeetingAction => ({
  id: s(l.id),
  reuniaoId: s(l.meeting_id),
  texto: s(l.text),
  dono: l.owner == null ? null : s(l.owner),
  prazo: l.due == null ? null : s(l.due),
  feita: n(l.done) === 1,
  tarefaId: l.task_id == null ? null : s(l.task_id),
  criadaEm: n(l.created_at),
})

export const toMeetingAudio = (l: Line): MeetingAudio => ({
  id: s(l.id),
  reuniaoId: s(l.meeting_id),
  quem: s(l.speaker) === 'eu' ? 'eu' : 'outros',
  inicioMs: n(l.start_ms),
  fimMs: n(l.end_ms),
  tipo: s(l.type),
  estado: s(l.state) as MeetingAudio['estado'],
  tentativas: n(l.attempts),
  erro: l.error == null ? null : s(l.error),
  criadoEm: n(l.created_at),
})

export const toTask = (l: Line): Task => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  numero: n(l.number),
  titulo: s(l.title),
  descricao: s(l.description),
  estado: s(l.state) as TaskState,
  agenteId: or(l.agent_id),
  criadaPor: or(l.created_by),
  conversaId: or(l.conversation_id),
  prazo: l.due === null || l.due === undefined ? null : n(l.due),
  prioridade: (s(l.priority) || 'normal') as Priority,
  arquivada: Boolean(l.archived),
  comentarios: json<TaskComment[]>(l.comments, []).map((c) => ({
    ...c,
    autorTipo: englishText('messages.author_type', c.autorTipo) as TaskComment['autorTipo'],
  })),
  plano: json<TaskPlanItem[]>(l.plan, []),
  progresso: json<ProgressRecord[]>(l.progress, []),
  provas: json<TaskProof[]>(l.proofs, []),
  continuar: l.keep_going === undefined ? true : Boolean(l.keep_going),
  voltas: l.rounds === undefined ? 0 : n(l.rounds),
  criadoEm: n(l.created_at),
  atualizadoEm: n(l.updated_at),
})

export const triggerHash = (token: string) => createHash('sha256').update(token).digest('hex')

export const toRoutine = (l: Line): Routine => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  agenteId: s(l.agent_id),
  nome: s(l.name),
  quando: s(l.schedule),
  instrucao: s(l.instruction),
  conversaId: or(l.conversation_id),
  ativa: Boolean(l.active),
  proximaEm: or(l.next_at),
  ultimaEm: or(l.last_at),
  ultimoEstado: or(l.last_state),
  gatilho: (s(l.trigger_type) || 'schedule') as Routine['gatilho'],
  token: null,
  temEndereco: or(l.token_hash) !== null,
  ...(l.trusted_source ? { trustedSource: true } : {}),
  ...(l.limited_to ? { limitedTo: s(l.limited_to) } : {}),
  ...(l.stopped_at ? { stoppedAt: n(l.stopped_at) } : {}),
  ...(l.created_by ? { createdBy: s(l.created_by) } : {}),
  criadoEm: n(l.created_at),
})

export const toDelivery = (l: Line): Delivery => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  agenteId: s(l.agent_id),
  execucaoId: or(l.run_id),
  titulo: s(l.title),
  formato: s(l.format),
  caminho: s(l.path),
  tamanho: n(l.size),
  fixada: Boolean(l.pinned),
  criadoEm: n(l.created_at),
})

export const toConnection = (l: Line): Connection => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  app: s(l.app),
  nome: s(l.name),
  slug: s(l.slug),
  transporte: s(l.transport) as Connection['transporte'],
  url: s(l.url),
  args: json(l.args, []),
  autenticacao: s(l.authentication) as Connection['autenticacao'],
  estado: s(l.state) as Connection['estado'],
  erro: or(l.error),
  ferramentas: json(l.tools, []),
  cabecalhos: json(l.headers, []),
  criadoEm: n(l.created_at),
  atualizadoEm: n(l.updated_at),
})

export const toMemory = (l: Line): Memory => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  agenteId: s(l.agent_id),
  texto: s(l.text),
  origem: s(l.source) as Memory['origem'],
  estado: s(l.state) as Memory['estado'],
  ...(l.created_by ? { createdBy: s(l.created_by) } : {}),
  criadoEm: n(l.created_at),
})

export const toSkill = (l: Line): Skill => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  agenteId: or(l.agent_id),
  nome: s(l.name),
  titulo: s(l.title),
  descricao: s(l.description),
  instrucao: s(l.instruction),
  estado: s(l.state) === 'proposed' ? 'proposed' : 'active',
  versao: n(l.version) || 1,
  ...(l.source_repo
    ? { origem: { repositorio: s(l.source_repo), caminho: s(l.source_path), commit: s(l.source_commit) } }
    : {}),
  usos: n(l.uses),
  criadoEm: n(l.created_at),
  atualizadoEm: n(l.updated_at),
})

export const toPage = (l: Line): WikiPage => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  slug: s(l.slug),
  titulo: s(l.title),
  corpo: s(l.body),
  autorTipo: s(l.author_type) as WikiPage['autorTipo'],
  autorId: or(l.author_id),
  editorTipo: s(l.editor_type) as WikiPage['editorTipo'],
  editorId: or(l.editor_id),
  fixada: Boolean(l.pinned),
  sempre: Boolean(l.always),
  tipo: s(l.type) || 'nota',
  resumo: s(l.summary),
  tags: json<string[]>(l.tags, []),
  setorId: or(l.department_id),
  estado: (s(l.state) || 'active') as WikiPage['estado'],
  revisadaEm: n(l.reviewed_at),
  proposta: json<WikiPage['proposta']>(l.proposal, null),
  criadoEm: n(l.created_at),
  atualizadoEm: n(l.updated_at),
})

export const toMachine = (l: Line): Machine => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  nome: s(l.name),
  tipo: s(l.type) as Machine['tipo'],
  estado: s(l.state) as Machine['estado'],
  sistema: json<Machine['sistema']>(l.os, null),
  ultimoSinal: l.last_signal === null ? null : n(l.last_signal),
  saiuSemAviso: n(l.left_without_notice) === 1,
  erro: or(l.error),
  nuvem: json<Machine['nuvem']>(l.cloud, null),
  criadoEm: n(l.created_at),
})

export const toIntegration = (l: Line): Integration => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  nome: s(l.name),
  descricao: s(l.description),
  canais: json(l.channels, []),
  prefixo: s(l.prefix),
  criadoPor: or(l.created_by),
  criadoEm: n(l.created_at),
  usadaEm: l.used_at == null ? null : n(l.used_at),
  revogadaEm: l.revoked_at == null ? null : n(l.revoked_at),
})

export const toAiAccount = (l: Line): AiAccount => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  provedor: s(l.provider) as AiAccount['provedor'],
  apelido: s(l.nickname),
  email: s(l.email),
  plano: s(l.plan),
  ordem: n(l.sort_order),
  estado: s(l.state) as AiAccountState,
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

export const toVaultItem = (l: Line): VaultItem => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  tipo: s(l.type) as VaultItem['tipo'],
  nome: s(l.name),
  site: s(l.site),
  usuario: s(l.username),
  descricao: s(l.description),
  agentes: json<string[] | null>(l.agents, null),
  criadoPor: or(l.created_by),
  criadoEm: n(l.created_at),
  atualizadoEm: n(l.updated_at),
  usadoEm: l.used_at === null ? null : n(l.used_at),
  expiraEm: l.expires_at === null || l.expires_at === undefined ? null : n(l.expires_at),
})

export const toEvent = (l: Line): BrotoEvent => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  tipo: s(l.type),
  atorTipo: s(l.actor_type) as BrotoEvent['atorTipo'],
  atorId: or(l.actor_id),
  iniciador: (or(l.initiator) ?? 'nao_registrado') as BrotoEvent['iniciador'],
  iniciadorId: or(l.initiator_id),
  resumo: s(l.summary),
  dados: englishEventData(s(l.type), json(l.data, {})),
  criadoEm: n(l.created_at),
})

export const toWatcher = (l: Record<string, unknown>): Watcher => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  agenteId: s(l.agent_id),
  conversaId: or(l.conversation_id),
  threadId: or(l.thread_id),
  pessoaId: or(l.person_id),
  tipo: s(l.type) as Watcher['tipo'],
  alvo: englishWatcherTarget(json<Record<string, unknown>>(l.target, {})),
  motivo: s(l.reason),
  estado: s(l.state) as Watcher['estado'],
  proximaEm: n(l.next_at),
  expiraEm: n(l.expires_at),
  criadoEm: n(l.created_at),
  disparouEm: l.fired_at == null ? null : n(l.fired_at),
  ...(l.stopped_at == null ? {} : { stoppedAt: n(l.stopped_at) }),
})
