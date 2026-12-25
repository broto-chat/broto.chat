import {
  type Agent,
  type AiAccount,
  type Approval,
  type AppTool,
  type AuthorshipRole,
  type BrotoEvent,
  type CheckRequest,
  type Connection,
  type Conversation,
  DEFAULT_SETTINGS,
  type Delegation,
  type Delivery,
  type Department,
  type Invite,
  type Machine,
  type ManagementChange,
  type Meeting,
  type MeetingSnippet,
  type Memory,
  type Message,
  type Notice,
  type Participant,
  type PrAuthorship,
  type Proposal,
  type PrVerdict,
  type Routine,
  type Run,
  type ScheduledMessage,
  type Scope,
  type Session,
  type Skill,
  type Task,
  type TeamRole,
  type VaultItem,
  type WikiPage,
  type Workspace,
} from '@broto/types'

export const MIN = 60_000

export const HOUR = 60 * MIN

export const DAY = 24 * HOUR

export const now = () => Date.now()

export const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

let seq = 0

export const newId = (p: string) => `${p}${(++seq).toString(36)}${Math.random().toString(36).slice(2, 6)}`

export class RequestError extends Error {
  constructor(
    readonly status: number,
    msg: string,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(msg)
  }
}

export function demoCode(code: unknown) {
  const c = String(code ?? '').replace(/\s/g, '')
  if (!c) throw new RequestError(401, 'Enter the code from your authenticator app.', { precisaCodigo: true })
  if (!/^\d{6}$/.test(c))
    throw new RequestError(401, 'That code does not match. Use the most recent one.', { precisaCodigo: true })
}

export interface DPerson {
  id: string
  nome: string
  email: string
  cargo: 'owner' | 'admin' | 'member'
  cargos: string[]
  setores?: string[]
  escopo?: Scope | null
  foto?: string | null
  idioma?: 'pt-BR' | 'en' | 'es'
  doisFatores?: boolean
  criadoEm: number
}

export const eu: DPerson = {
  id: 'p-enrick',
  nome: 'Enrick Santos',
  email: 'enrick@broto.chat',
  cargo: 'owner',
  cargos: [],
  criadoEm: now() - 40 * DAY,
}

export const people: DPerson[] = [
  eu,
  {
    id: 'p-marina',
    nome: 'Marina Costa',
    email: 'marina@broto.chat',
    cargo: 'admin',
    cargos: [],
    criadoEm: now() - 30 * DAY,
  },
  {
    id: 'p-caio',
    nome: 'Caio Lima',
    email: 'caio@broto.chat',
    cargo: 'member',
    cargos: ['ct-lider'],
    criadoEm: now() - 12 * DAY,
  },
  {
    id: 'p-julia',
    nome: 'Júlia Reis',
    email: 'julia@broto.chat',
    cargo: 'member',
    cargos: ['ct-vendas'],
    criadoEm: now() - 8 * DAY,
  },
]

export const demoMembers = () =>
  people.map(({ id, nome, email, cargo, cargos, setores: s, escopo }) => ({
    id,
    nome,
    email,
    cargo,
    cargos,
    setores: s ?? [],
    escopo: escopo ?? null,
  }))

export const invites: Invite[] = []

export const demoSessions: Session[] = [
  {
    id: 's-este',
    tipo: 'browser',
    nome: 'This browser',
    criadoEm: now() - 3 * DAY,
    usadoEm: now(),
    expiraEm: now() + 27 * DAY,
    atual: true,
  },
  {
    id: 's-celular',
    tipo: 'browser',
    nome: 'Safari on iOS',
    criadoEm: now() - 9 * DAY,
    usadoEm: now() - 20 * HOUR,
    expiraEm: now() + 21 * DAY,
    atual: false,
  },
]

export const ws: Workspace = {
  id: 'broto',
  nome: 'Broto Team',
  criadoEm: now() - 40 * DAY,
  ajustes: { ...DEFAULT_SETTINGS },
}

export const agents: Agent[] = []

export const departments: Department[] = []

export const teamRoles: TeamRole[] = [
  {
    id: 'ct-lider',
    workspaceId: 'broto',
    nome: 'Area lead',
    cor: 'violet',
    descricao: "Organizes the team and approves the work of the area's agents",
    permissoes: ['equipe.organizar', 'agentes.aprovar', 'custos.ver'],
    criadoEm: now() - 20 * DAY,
  },
  {
    id: 'ct-vendas',
    workspaceId: 'broto',
    nome: 'Sales',
    cor: 'orange',
    descricao: 'Talks to the sales agents and connects the CRM',
    permissoes: ['apps.conectar'],
    criadoEm: now() - 8 * DAY,
  },
]

export const conversations: (Conversation & { lidaEm: number })[] = []

export const participants = new Map<string, Participant[]>()

export const messages: Message[] = []

export const runs: Run[] = []

export const delegations: Delegation[] = []

export const approvals: Approval[] = []

export const demoChanges: ManagementChange[] = []

export const demoProposals: Proposal[] = []

export const tasks: Task[] = []

export const routines: Routine[] = []

export const deliveries: Delivery[] = []

export const events: BrotoEvent[] = []

export const disks = new Map<string, Map<string, string>>()

export const memories: Memory[] = []

export const skills: Skill[] = []

export const scheduled: ScheduledMessage[] = []

export const demoMeetings: Meeting[] = []

export const demoSnippets: MeetingSnippet[] = []

export const demoAccount = (
  o: Partial<AiAccount> & Pick<AiAccount, 'id' | 'provedor' | 'apelido'>,
): AiAccount => ({
  workspaceId: 'w-demo',
  email: '',
  plano: '',
  ordem: 0,
  estado: 'active',
  limiteAte: null,
  ultimos4: '',
  criadoPor: null,
  criadoEm: Date.now() - 20 * 86_400_000,
  atualizadoEm: Date.now(),
  removidaEm: null,
  ...o,
})

export const aiAccounts: AiAccount[] = [
  demoAccount({
    id: 'ci-1',
    provedor: 'claude-code',
    apelido: 'Work Claude',
    email: 'enrick@broto.chat',
    plano: 'max',
    ordem: 0,
  }),
  demoAccount({
    id: 'ci-2',
    provedor: 'claude-code',
    apelido: 'Personal Claude',
    email: 'enrick@gmail.com',
    plano: 'pro',
    ordem: 1,
    estado: 'limit',
    limiteAte: Date.now() + 2 * 3_600_000,
  }),
  demoAccount({ id: 'ci-3', provedor: 'anthropic', apelido: 'Team API', ultimos4: '7f3a', ordem: 2 }),
]

export const connections: Connection[] = []

export const stateInbox = { vistaEm: now() - 5 * HOUR, arquivadas: [] as string[] }

export const exampleChecks = [
  ...Array.from({ length: 18 }, (_, i) => ({
    criadoEm: now() - i * 5 * HOUR,
    dados: {
      repositorio: 'time-broto/site',
      ok: i % 6 !== 2,
      portoesFalhos: i % 6 === 2 ? ['testes'] : [],
      regras: 0,
      regrasNoContrato: 23 - Math.floor(i / 6),
    },
  })),
  ...Array.from({ length: 6 }, (_, i) => ({
    criadoEm: now() - (i + 1) * 4 * DAY,
    dados: {
      repositorio: 'time-broto/site',
      ok: true,
      portoesFalhos: [],
      regras: 0,
      regrasNoContrato: 20 - i,
    },
  })),
  ...Array.from({ length: 7 }, (_, i) => ({
    criadoEm: now() - (i + 1) * 9 * HOUR,
    dados: {
      repositorio: 'time-broto/app',
      ok: i % 3 !== 0,
      portoesFalhos: [],
      regras: i % 3 === 0 ? 1 : 0,
      regrasNoContrato: 4,
    },
  })),
]

const demoCheck = {
  workspaceId: 'ws-demo',
  sha: 'a1b2c3d',
  auditoria: '',
  prova: '',
  tarefaId: null,
  pessoaId: null,
  origemConversaId: null,
  origemTarefaId: null,
}

export const exampleVerdicts: PrVerdict[] = [
  {
    ...demoCheck,
    id: 'vd-1',
    repositorio: 'time-broto/site',
    numero: 214,
    ramo: 'feat/annual-pricing',
    patchId: 'pt-214',
    verificadorId: 'ag-bia',
    verificador: 'Bia',
    aprovado: true,
    motivo: 'The diff does what the description says and the pricing page tests passed on the copy.',
    em: now() - 2 * HOUR,
    valeAte: now() + 4 * HOUR,
  },
  {
    ...demoCheck,
    id: 'vd-2',
    repositorio: 'time-broto/site',
    numero: 209,
    ramo: 'fix/footer',
    patchId: 'pt-209',
    verificadorId: 'ag-max',
    verificador: 'Max',
    aprovado: false,
    motivo: 'It changes the header too, and the description does not say so. The menu test fails on mobile.',
    em: now() - 5 * HOUR,
    valeAte: now() + HOUR,
  },
  {
    ...demoCheck,
    id: 'vd-3',
    repositorio: 'time-broto/site',
    numero: 201,
    ramo: 'feat/blog',
    patchId: 'pt-201',
    verificadorId: 'ag-bia',
    verificador: 'Bia',
    aprovado: true,
    motivo: 'Approved; the author did not merge in time.',
    em: now() - 30 * HOUR,
    valeAte: now() - 24 * HOUR,
  },
]

export const exampleRequests: CheckRequest[] = [
  {
    ...demoCheck,
    id: 'pv-1',
    repositorio: 'time-broto/site',
    numero: 216,
    ramo: 'feat/search',
    patchId: 'pt-216',
    autorId: 'ag-teo',
    verificadorId: 'ag-bia',
    estado: 'requested',
    criadoEm: now() - 20 * 60_000,
    atualizadoEm: now() - 20 * 60_000,
  },
  {
    ...demoCheck,
    id: 'pv-2',
    repositorio: 'time-broto/app',
    numero: 88,
    ramo: 'feat/notifications',
    patchId: 'pt-88',
    autorId: 'ag-rui',
    verificadorId: null,
    estado: 'no_candidate',
    criadoEm: now() - 3 * HOUR,
    atualizadoEm: now() - 3 * HOUR,
  },
]

const author = (agentId: string, repository: string, branch: string, role: AuthorshipRole): PrAuthorship => ({
  workspaceId: 'ws-demo',
  repositorio: repository,
  ramo: branch,
  patchId: null,
  agenteId: agentId,
  papel: role,
  numero: null,
  em: now() - 6 * HOUR,
})

export const exampleAuthorship: PrAuthorship[] = [
  author('ag-teo', 'time-broto/site', 'feat/annual-pricing', 'created_branch'),
  author('ag-teo', 'time-broto/site', 'feat/annual-pricing', 'opened_pr'),
  author('ag-ana', 'time-broto/site', 'fix/footer', 'created_branch'),
  author('ag-ana', 'time-broto/site', 'fix/footer', 'checked'),
  author('ag-teo', 'time-broto/site', 'feat/blog', 'created_branch'),
  author('ag-teo', 'time-broto/site', 'feat/search', 'created_branch'),
  author('ag-teo', 'time-broto/site', 'feat/search', 'asked_to_merge'),
  author('ag-rui', 'time-broto/app', 'feat/notifications', 'created_branch'),
]

export const f = (name: string, title: string, readingOnly: boolean, destructive = false): AppTool => ({
  nome: name,
  titulo: title,
  descricao: title,
  parametros: { type: 'object', properties: {} },
  soLeitura: readingOnly,
  destrutiva: destructive,
  impressao: `demo-${name}`,
})

export const DEMO_TOOLS: Record<string, AppTool[]> = {
  github: [
    f('search_issues', 'Search issues', true),
    f('get_pull_request', 'Read pull request', true),
    f('list_commits', 'List commits', true),
    f('create_issue', 'Create issue', false),
    f('add_issue_comment', 'Comment on the issue', false),
    f('merge_pull_request', 'Merge the pull request', false, true),
  ],
  slack: [
    f('slack_search_public', 'Search messages', true),
    f('slack_read_channel', 'Read channel', true),
    f('slack_read_thread', 'Read thread', true),
    f('slack_send_message', 'Send message', false),
    f('slack_add_reaction', 'React', false),
  ],
  notion: [
    f('notion-search', 'Search Notion', true),
    f('notion-fetch', 'Read page', true),
    f('notion-create-pages', 'Create page', false),
    f('notion-update-page', 'Edit page', false),
  ],
  linear: [f('list_issues', 'List issues', true), f('create_issue', 'Create issue', false)],
  atlassian: [
    f('searchJiraIssuesUsingJql', 'Search Jira', true),
    f('createJiraIssue', 'Create issue', false),
  ],
  asana: [f('asana_search_tasks', 'Search tasks', true), f('asana_create_task', 'Create task', false)],
  sentry: [f('search_issues', 'Search errors', true), f('get_issue_details', 'Read error', true)],
  context7: [
    f('resolve-library-id', 'Find library', true),
    f('get-library-docs', 'Read documentation', true),
  ],
  playwright: [
    f('browser_navigate', 'Open page', false),
    f('browser_snapshot', 'Read the page', true),
    f('browser_click', 'Click', false),
    f('browser_type', 'Type', false),
  ],
  arquivos: [
    f('list_directory', 'List folder', true),
    f('read_text_file', 'Read file', true),
    f('write_file', 'Write file', false),
  ],
  mcp: [f('consultar', 'Query', true), f('registrar', 'Log', false)],
}

export const listeners = new Set<(a: Notice) => void>()

export const notify = (a: Notice) => {
  for (const o of listeners) o(structuredClone(a))
}

export const pages: WikiPage[] = []

export const machines: Machine[] = []

export const vault: VaultItem[] = []

export const assumed = new Map<string, string>()

export const continuations = new Map<string, () => void>()

export const stopped = new Set<string>()

export const queues = new Map<string, Promise<void>>()

export const delegationWaits = new Map<string, (d: Delegation) => void>()
