import type { ChangeTarget, ManagementItem } from './management'
import type { Access } from './tools'
export const RENAMED_VALUES = {
  'tasks.state': { a_fazer: 'todo', fazendo: 'doing', revisao: 'review', feita: 'done' },
  'tasks.priority': { baixa: 'low', alta: 'high' },
  'routines.trigger_type': { agenda: 'schedule' },
  'routines.schedule': { 'uma vez': 'once' },
  'memories.state': { ativa: 'active', sugerida: 'suggested' },
  'pages.state': { ativa: 'active', sugerida: 'suggested', arquivada: 'archived' },
  'skills.state': { proposta: 'proposed', ativa: 'active' },
  'watchers.state': { ativa: 'active', disparou: 'fired', vencida: 'expired', cancelada: 'canceled' },
  'watchers.type': { processo: 'process', gancho: 'hook', pagina: 'page' },
  'cards.state': { aberto: 'open', resolvido: 'resolved', expirado: 'expired' },
  'scheduled_messages.state': {
    agendada: 'scheduled',
    enviada: 'sent',
    cancelada: 'canceled',
    falhou: 'failed',
  },
  'meetings.state': { gravando: 'recording', resumindo: 'summarizing', pronta: 'ready', falhou: 'failed' },
  'meetings.model': {
    geral: 'general',
    'um-a-um': 'one-on-one',
    cliente: 'client',
    entrevista: 'interview',
    planejamento: 'planning',
  },
  'meeting_audios.state': { pendente: 'pending', feito: 'done', vazio: 'empty', falhou: 'failed' },
  'models_by_series.model': {
    geral: 'general',
    'um-a-um': 'one-on-one',
    cliente: 'client',
    entrevista: 'interview',
    planejamento: 'planning',
  },
  'housekeeping.state': {
    aberto: 'open',
    cutucado: 'nudged',
    perguntado: 'asked',
    adiado: 'snoozed',
    resolvido: 'resolved',
  },
  'housekeeping.type': {
    tarefa_parada: 'stalled_task',
    tarefa_esquecida: 'forgotten_task',
    copia_pendente: 'pending_copy',
    disco_apertado: 'tight_disk',
    cerebro: 'brain',
    pasta_arquivada: 'archived_folder',
  },
  'housekeeping.decision': { continuar: 'continue', descontinuar: 'discontinue', depois: 'later' },
  'pr_authorship.role': {
    criou_ramo: 'created_branch',
    abriu_pr: 'opened_pr',
    conferiu: 'checked',
    pediu_juntar: 'asked_to_merge',
    empurrou: 'pushed',
  },
  'pr_verification_requests.state': {
    pedido: 'requested',
    sem_candidato: 'no_candidate',
    esgotado: 'exhausted',
    sem_veredito: 'no_verdict',
    respondido: 'answered',
  },
  'events.initiator': {
    pessoa: 'person',
    rotina: 'routine',
    passagem: 'handoff',
    meta: 'goal',
    memoria: 'memory',
    sistema: 'system',
    nao_registrado: 'unrecorded',
  },
  'connections.state': {
    nova: 'new',
    ligada: 'connected',
    'precisa-entrar': 'needs-login',
    erro: 'error',
    desligada: 'disconnected',
  },
  'connections.authentication': { nenhuma: 'none' },
  'machines.state': { nova: 'new', ligada: 'connected', desligada: 'disconnected', erro: 'error' },
  'machines.type': { servidor: 'server', conectada: 'connected', nuvem: 'cloud' },
  'sessions.type': { navegador: 'browser' },
  'ai_accounts.state': { ativa: 'active', limite: 'limit', invalida: 'invalid', desativada: 'disabled' },
  'approvals.state': { pendente: 'pending', aprovada: 'approved', recusada: 'declined', expirada: 'expired' },
  'approvals.decided_where': { conversa: 'conversation', caixa: 'inbox', celular: 'phone' },
  'approvals.decided_method': {
    toque: 'tap',
    segurar: 'hold',
    segurar_teclado: 'hold_keyboard',
    dois_passos: 'two_step',
  },
  'delegations.state': {
    enviada: 'sent',
    trabalhando: 'working',
    precisa_info: 'needs_info',
    concluida: 'completed',
    falhou: 'failed',
    expirou: 'expired',
    cancelada: 'canceled',
  },
  'proposals.state': { aberta: 'open', aplicada: 'applied', recusada: 'declined', falhou: 'failed' },
  'runs.state': {
    na_fila: 'queued',
    rodando: 'running',
    esperando: 'waiting',
    pronta: 'ready',
    falhou: 'failed',
    parada: 'stopped',
  },
  'routines.last_state': {
    na_fila: 'queued',
    rodando: 'running',
    esperando: 'waiting',
    pronta: 'ready',
    falhou: 'failed',
    parada: 'stopped',
  },
  'inbound_events.state': {
    pendente: 'pending',
    processando: 'processing',
    feito: 'done',
    falhou: 'failed',
    descartado: 'discarded',
  },
  'inbound_events.type': {
    mensagem: 'message',
    rotina: 'routine',
    tarefa: 'task',
    continuar: 'continue',
    refazer: 'redo',
  },
  'effects.state': { fazendo: 'doing', feito: 'done', falhou: 'failed' },
  'agents.state': {
    parado: 'idle',
    pensando: 'thinking',
    trabalhando: 'working',
    esperando: 'waiting',
    respondeu: 'replied',
    falhou: 'failed',
    dormindo: 'sleeping',
  },
  'agents.effort': { baixo: 'low', medio: 'medium', alto: 'high' },
  'agents.switch_policy': { perguntar: 'ask', automatico: 'automatic', nunca: 'never' },
  'approvals.risk': { baixo: 'low', medio: 'medium', alto: 'high' },
  'conversations.type': { canal: 'channel', direta: 'direct' },
  'participants.type': { pessoa: 'person', agente: 'agent' },
  'messages.author_type': { pessoa: 'person', agente: 'agent', sistema: 'system', integracao: 'integration' },
  'reactions.author_type': { pessoa: 'person', agente: 'agent' },
  'pages.author_type': { pessoa: 'person', agente: 'agent' },
  'pages.editor_type': { pessoa: 'person', agente: 'agent' },
  'changes.author_type': { pessoa: 'person', agente: 'agent' },
  'events.actor_type': { pessoa: 'person', agente: 'agent', sistema: 'system' },
  'memories.source': { pessoa: 'person', agente: 'agent' },
  'members.role': { dono: 'owner', membro: 'member' },
  'invites.role': { dono: 'owner', membro: 'member' },
  'connection_uses.level': { ler: 'read', escrever: 'write' },
  'conversation_scope.access': { nenhum: 'none', ler: 'read', escrever: 'write' },
  'conversation_scope.previous': { nenhum: 'none', ler: 'read', escrever: 'write' },
  'agents.access': { nenhum: 'none', ler: 'read', escrever: 'write' },
  'agents.model': { padrão: 'default' },
  'runs.model': { padrão: 'default' },
  'ai_accounts.model': { padrão: 'default' },
} as const satisfies Record<string, Record<string, string>>

export type ValueField = keyof typeof RENAMED_VALUES

const old = new Map<string, ReadonlyMap<string, string>>(
  Object.entries(RENAMED_VALUES).map(([field, values]) => [field, new Map(Object.entries(values))]),
)

export function englishValue(field: ValueField, value: unknown): unknown {
  if (typeof value !== 'string') return value
  return old.get(field)?.get(value) ?? value
}

export const AGENT_VOCABULARY = {
  verdict: { aprova: 'approve', reprova: 'reject' },
  watchCondition: { aparecer: 'appear', sumir: 'disappear', mudar: 'change' },
  watchType: { pagina: 'page' },
  silence: { '[[silencio]]': '[[silence]]' },
} as const satisfies Record<string, Record<string, string>>

export const englishVocabulary = (field: keyof typeof AGENT_VOCABULARY, value: string): string =>
  (AGENT_VOCABULARY[field] as Record<string, string>)[value] ?? value

export const englishAccesses = (accesses: unknown): Record<string, Access> => {
  if (!accesses || typeof accesses !== 'object' || Array.isArray(accesses)) return {}
  return Object.fromEntries(
    Object.entries(accesses).map(([group, level]) => [group, englishValue('agents.access', level) as Access]),
  )
}

export const englishRole = (id: string) => englishText('members.role', id)

export const englishText = (field: ValueField, value: string) => englishValue(field, value) as string

type Data = Record<string, unknown>

const rename = (data: Data, fields: Record<string, ValueField>): Data => {
  const out = { ...data }
  for (const [key, field] of Object.entries(fields)) if (key in out) out[key] = englishValue(field, out[key])
  if (out.acessos && typeof out.acessos === 'object') out.acessos = englishAccesses(out.acessos)
  return out
}

const AGENT_DATA: Record<string, ValueField> = {
  esforco: 'agents.effort',
  modelo: 'agents.model',
  estado: 'agents.state',
  politicaTroca: 'agents.switch_policy',
}

const CHANGE_DATA: Partial<Record<ChangeTarget, Record<string, ValueField>>> = {
  agente: AGENT_DATA,
  pessoa: { cargo: 'members.role' },
  convite: { cargo: 'invites.role' },
  rotina: { quando: 'routines.schedule' },
  maquina: { tipo: 'machines.type' },
}

export const englishChangeData = (target: ChangeTarget, data: Data): Data =>
  rename(data, CHANGE_DATA[target] ?? {})

const englishParticipants = (list: unknown) =>
  Array.isArray(list) ? list.map((p: Data) => rename(p, { tipo: 'participants.type' })) : list

export function englishItem(item: ManagementItem): ManagementItem {
  if (!('dados' in item)) return item
  let data = item.dados as Data
  if (item.tipo === 'criar_agente' || item.tipo === 'alterar_agente') data = rename(data, AGENT_DATA)
  else if (item.tipo === 'alterar_pessoa') data = rename(data, { cargo: 'members.role' })
  else if (item.tipo === 'convidar_pessoa') data = rename(data, { cargo: 'invites.role' })
  else if (item.tipo === 'criar_rotina') data = rename(data, { quando: 'routines.schedule' })
  else if (item.tipo === 'criar_canal' || item.tipo === 'alterar_canal') {
    data = { ...data }
    for (const key of ['entram', 'saem']) if (key in data) data[key] = englishParticipants(data[key])
  }
  return { ...item, dados: data } as ManagementItem
}
