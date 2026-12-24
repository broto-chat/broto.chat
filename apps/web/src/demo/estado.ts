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

export const HORA = 60 * MIN

export const DIA = 24 * HORA

export const agora = () => Date.now()

export const espera = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))

let seq = 0

export const novoId = (p: string) => `${p}${(++seq).toString(36)}${Math.random().toString(36).slice(2, 6)}`

export class ErroPedido extends Error {
  constructor(
    readonly status: number,
    msg: string,
    readonly extra: Record<string, unknown> = {},
  ) {
    super(msg)
  }
}

export function codigoDemo(codigo: unknown) {
  const c = String(codigo ?? '').replace(/\s/g, '')
  if (!c) throw new ErroPedido(401, 'Enter the code from your authenticator app.', { precisaCodigo: true })
  if (!/^\d{6}$/.test(c))
    throw new ErroPedido(401, 'That code does not match. Use the most recent one.', { precisaCodigo: true })
}

export interface PessoaD {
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

export const eu: PessoaD = {
  id: 'p-enrick',
  nome: 'Enrick Santos',
  email: 'enrick@broto.chat',
  cargo: 'owner',
  cargos: [],
  criadoEm: agora() - 40 * DIA,
}

export const pessoas: PessoaD[] = [
  eu,
  {
    id: 'p-marina',
    nome: 'Marina Costa',
    email: 'marina@broto.chat',
    cargo: 'admin',
    cargos: [],
    criadoEm: agora() - 30 * DIA,
  },
  {
    id: 'p-caio',
    nome: 'Caio Lima',
    email: 'caio@broto.chat',
    cargo: 'member',
    cargos: ['ct-lider'],
    criadoEm: agora() - 12 * DIA,
  },
  {
    id: 'p-julia',
    nome: 'Júseiva Reis',
    email: 'julia@broto.chat',
    cargo: 'member',
    cargos: ['ct-vendas'],
    criadoEm: agora() - 8 * DIA,
  },
]

export const membrosDemo = () =>
  pessoas.map(({ id, nome, email, cargo, cargos, setores: s, escopo }) => ({
    id,
    nome,
    email,
    cargo,
    cargos,
    setores: s ?? [],
    escopo: escopo ?? null,
  }))

export const convites: Invite[] = []

export const sessoesDemo: Session[] = [
  {
    id: 's-este',
    tipo: 'browser',
    nome: 'This browser',
    criadoEm: agora() - 3 * DIA,
    usadoEm: agora(),
    expiraEm: agora() + 27 * DIA,
    atual: true,
  },
  {
    id: 's-celular',
    tipo: 'browser',
    nome: 'Safari on iOS',
    criadoEm: agora() - 9 * DIA,
    usadoEm: agora() - 20 * HORA,
    expiraEm: agora() + 21 * DIA,
    atual: false,
  },
]

export const ws: Workspace = {
  id: 'broto',
  nome: 'Broto Team',
  criadoEm: agora() - 40 * DIA,
  ajustes: { ...DEFAULT_SETTINGS },
}

export const agentes: Agent[] = []

export const setores: Department[] = []

export const cargosTime: TeamRole[] = [
  {
    id: 'ct-lider',
    workspaceId: 'broto',
    nome: 'Area lead',
    cor: 'violet',
    descricao: "Organizes the team and approves the work of the area's agents",
    permissoes: ['equipe.organizar', 'agentes.aprovar', 'custos.ver'],
    criadoEm: agora() - 20 * DIA,
  },
  {
    id: 'ct-vendas',
    workspaceId: 'broto',
    nome: 'Sales',
    cor: 'orange',
    descricao: 'Talks to the sales agents and connects the CRM',
    permissoes: ['apps.conectar'],
    criadoEm: agora() - 8 * DIA,
  },
]

export const conversas: (Conversation & { lidaEm: number })[] = []

export const participantes = new Map<string, Participant[]>()

export const mensagens: Message[] = []

export const execucoes: Run[] = []

export const delegacoes: Delegation[] = []

export const aprovacoes: Approval[] = []

export const mudancasDemo: ManagementChange[] = []

export const propostasDemo: Proposal[] = []

export const tarefas: Task[] = []

export const rotinas: Routine[] = []

export const entregas: Delivery[] = []

export const eventos: BrotoEvent[] = []

export const discos = new Map<string, Map<string, string>>()

export const memorias: Memory[] = []

export const habilidades: Skill[] = []

export const agendadas: ScheduledMessage[] = []

export const reunioesDemo: Meeting[] = []

export const trechosDemo: MeetingSnippet[] = []

export const contaDemo = (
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

export const contasIa: AiAccount[] = [
  contaDemo({
    id: 'ci-1',
    provedor: 'claude-code',
    apelido: 'Work Claude',
    email: 'enrick@broto.chat',
    plano: 'max',
    ordem: 0,
  }),
  contaDemo({
    id: 'ci-2',
    provedor: 'claude-code',
    apelido: 'Personal Claude',
    email: 'enrick@gmail.com',
    plano: 'pro',
    ordem: 1,
    estado: 'limit',
    limiteAte: Date.now() + 2 * 3_600_000,
  }),
  contaDemo({ id: 'ci-3', provedor: 'anthropic', apelido: 'Team API', ordem: 2 }),
]

export const conexoes: Connection[] = []

export const caixaEstado = { vistaEm: agora() - 5 * HORA, arquivadas: [] as string[] }

export const verificacoesDeExemplo = [
  ...Array.from({ length: 18 }, (_, i) => ({
    criadoEm: agora() - i * 5 * HORA,
    dados: {
      repositorio: 'time-broto/site',
      ok: i % 6 !== 2,
      portoesFalhos: i % 6 === 2 ? ['testes'] : [],
      regras: 0,
      regrasNoContrato: 23 - Math.floor(i / 6),
    },
  })),
  ...Array.from({ length: 6 }, (_, i) => ({
    criadoEm: agora() - (i + 1) * 4 * DIA,
    dados: {
      repositorio: 'time-broto/site',
      ok: true,
      portoesFalhos: [],
      regras: 0,
      regrasNoContrato: 20 - i,
    },
  })),
  ...Array.from({ length: 7 }, (_, i) => ({
    criadoEm: agora() - (i + 1) * 9 * HORA,
    dados: {
      repositorio: 'time-broto/app',
      ok: i % 3 !== 0,
      portoesFalhos: [],
      regras: i % 3 === 0 ? 1 : 0,
      regrasNoContrato: 4,
    },
  })),
]

const verificacaoDemo = {
  workspaceId: 'ws-demo',
  sha: 'a1b2c3d',
  auditoria: '',
  prova: '',
  tarefaId: null,
  pessoaId: null,
  origemConversaId: null,
  origemTarefaId: null,
}

export const vereditosDeExemplo: PrVerdict[] = [
  {
    ...verificacaoDemo,
    id: 'vd-1',
    repositorio: 'time-broto/site',
    numero: 214,
    ramo: 'feat/annual-pricing',
    patchId: 'pt-214',
    verificadorId: 'ag-bia',
    verificador: 'Bia',
    aprovado: true,
    motivo: 'The diff does what the description says and the pricing page tests passed on the copy.',
    em: agora() - 2 * HORA,
    valeAte: agora() + 4 * HORA,
  },
  {
    ...verificacaoDemo,
    id: 'vd-2',
    repositorio: 'time-broto/site',
    numero: 209,
    ramo: 'fix/footer',
    patchId: 'pt-209',
    verificadorId: 'ag-max',
    verificador: 'Max',
    aprovado: false,
    motivo: 'It changes the header too, and the description does not say so. The menu test fails on mobile.',
    em: agora() - 5 * HORA,
    valeAte: agora() + HORA,
  },
  {
    ...verificacaoDemo,
    id: 'vd-3',
    repositorio: 'time-broto/site',
    numero: 201,
    ramo: 'feat/blog',
    patchId: 'pt-201',
    verificadorId: 'ag-bia',
    verificador: 'Bia',
    aprovado: true,
    motivo: 'Approved; the author did not merge in time.',
    em: agora() - 30 * HORA,
    valeAte: agora() - 24 * HORA,
  },
]

export const pedidosDeExemplo: CheckRequest[] = [
  {
    ...verificacaoDemo,
    id: 'pv-1',
    repositorio: 'time-broto/site',
    numero: 216,
    ramo: 'feat/search',
    patchId: 'pt-216',
    autorId: 'ag-teo',
    verificadorId: 'ag-bia',
    estado: 'requested',
    criadoEm: agora() - 20 * 60_000,
    atualizadoEm: agora() - 20 * 60_000,
  },
  {
    ...verificacaoDemo,
    id: 'pv-2',
    repositorio: 'time-broto/app',
    numero: 88,
    ramo: 'feat/notifications',
    patchId: 'pt-88',
    autorId: 'ag-rui',
    verificadorId: null,
    estado: 'no_candidate',
    criadoEm: agora() - 3 * HORA,
    atualizadoEm: agora() - 3 * HORA,
  },
]

const autor = (agenteId: string, repositorio: string, ramo: string, papel: AuthorshipRole): PrAuthorship => ({
  workspaceId: 'ws-demo',
  repositorio,
  ramo,
  patchId: null,
  agenteId,
  papel,
  numero: null,
  em: agora() - 6 * HORA,
})

export const autoriaDeExemplo: PrAuthorship[] = [
  autor('ag-teo', 'time-broto/site', 'feat/annual-pricing', 'created_branch'),
  autor('ag-teo', 'time-broto/site', 'feat/annual-pricing', 'opened_pr'),
  autor('ag-ana', 'time-broto/site', 'fix/footer', 'created_branch'),
  autor('ag-ana', 'time-broto/site', 'fix/footer', 'checked'),
  autor('ag-teo', 'time-broto/site', 'feat/blog', 'created_branch'),
  autor('ag-teo', 'time-broto/site', 'feat/search', 'created_branch'),
  autor('ag-teo', 'time-broto/site', 'feat/search', 'asked_to_merge'),
  autor('ag-rui', 'time-broto/app', 'feat/notifications', 'created_branch'),
]

export const f = (nome: string, titulo: string, soLeitura: boolean, destrutiva = false): AppTool => ({
  nome,
  titulo,
  descricao: titulo,
  parametros: { type: 'object', properties: {} },
  soLeitura,
  destrutiva,
  impressao: `demo-${nome}`,
})

export const FERRAMENTAS_DEMO: Record<string, AppTool[]> = {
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

export const ouvintes = new Set<(a: Notice) => void>()

export const avisa = (a: Notice) => {
  for (const o of ouvintes) o(structuredClone(a))
}

export const paginas: WikiPage[] = []

export const maquinas: Machine[] = []

export const cofre: VaultItem[] = []

export const assumidas = new Map<string, string>()

export const continuacoes = new Map<string, () => void>()

export const paradas = new Set<string>()

export const filas = new Map<string, Promise<void>>()

export const esperasDelegacao = new Map<string, (d: Delegation) => void>()
