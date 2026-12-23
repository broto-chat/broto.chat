export const VALORES_RENOMEADOS = {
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
  'agents.model': { padrão: 'default' },
  'runs.model': { padrão: 'default' },
  'ai_accounts.model': { padrão: 'default' },
} as const satisfies Record<string, Record<string, string>>

export type CampoDeValor = keyof typeof VALORES_RENOMEADOS

const antigos = new Map<string, ReadonlyMap<string, string>>(
  Object.entries(VALORES_RENOMEADOS).map(([campo, valores]) => [campo, new Map(Object.entries(valores))]),
)

export function valorEmIngles(campo: CampoDeValor, valor: unknown): unknown {
  if (typeof valor !== 'string') return valor
  return antigos.get(campo)?.get(valor) ?? valor
}

export const VOCABULARIO_DOS_AGENTES = {
  verdict: { aprova: 'approve', reprova: 'reject' },
  watchCondition: { aparecer: 'appear', sumir: 'disappear', mudar: 'change' },
  watchType: { pagina: 'page' },
  silence: { '[[silencio]]': '[[silence]]' },
} as const satisfies Record<string, Record<string, string>>

export const vocabularioEmIngles = (campo: keyof typeof VOCABULARIO_DOS_AGENTES, valor: string): string =>
  (VOCABULARIO_DOS_AGENTES[campo] as Record<string, string>)[valor] ?? valor

export const cargoEmIngles = (id: string) => textoEmIngles('members.role', id)

export const textoEmIngles = (campo: CampoDeValor, valor: string) => valorEmIngles(campo, valor) as string
