interface Branch {
  novo: string
  filhos?: Tree
}

type Tree = Record<string, Branch>

const leaf = (novo: string): Branch => ({ novo })

const AGENT_TABS: Tree = {
  visao: leaf('overview'),
  instrucoes: leaf('instructions'),
  aparencia: leaf('appearance'),
  memoria: leaf('memory'),
  acesso: leaf('access'),
  cerebro: leaf('brain'),
  computador: leaf('computer'),
  rotinas: leaf('routines'),
}

const TEAM_VIEWS: Tree = {
  agentes: leaf('agents'),
  galeria: leaf('gallery'),
  pessoas: leaf('people'),
  lista: leaf('list'),
  organograma: leaf('org-chart'),
  mapa: leaf('map'),
  setores: leaf('departments'),
  modelos: leaf('templates'),
  governanca: leaf('governance'),
  pedidos: leaf('requests'),
}

const WORK_TABS: Tree = {
  tarefas: leaf('tasks'),
  rotinas: leaf('routines'),
  operacao: leaf('operation'),
  organizacao: leaf('organization'),
  entregas: leaf('deliverables'),
  agentes: leaf('agents'),
}

const LIBRARY_TABS: Tree = {
  arquivos: leaf('files'),
  habilidades: leaf('skills'),
  wiki: leaf('wiki'),
}

const SETTINGS_SECTIONS: Tree = {
  conta: leaf('account'),
  aparencia: leaf('appearance'),
  notificacoes: leaf('notifications'),
  inicio: leaf('overview'),
  onde: leaf('where'),
  comportamento: { novo: 'behavior', filhos: { autonomia: leaf('autonomy') } },
  autonomia: leaf('autonomy'),
  ia: {
    novo: 'ai',
    filhos: { uso: leaf('usage'), voz: leaf('voice'), agentes: leaf('agents') },
  },
  apps: {
    novo: 'apps',
    filhos: { loja: leaf('store'), acesso: leaf('access'), integracoes: leaf('integrations') },
  },
  maquinas: leaf('machines'),
  cofre: leaf('vault'),
  time: leaf('team'),
  pessoas: { novo: 'people', filhos: { convites: leaf('invites') } },
  cargos: leaf('roles'),
  historico: leaf('history'),
  auditoria: leaf('audit'),
  computador: leaf('computer'),
  servidor: leaf('server'),
  uso: leaf('usage'),
  geral: leaf('general'),
  agentes: leaf('agents'),
  provedores: leaf('providers'),
  contas: leaf('accounts'),
}

const TOP: Tree = {
  caixa: leaf('inbox'),
  uso: leaf('usage'),
  novo: leaf('new'),
  equipe: { novo: 'team', filhos: TEAM_VIEWS },
  agentes: leaf('agents'),
  trabalho: { novo: 'work', filhos: WORK_TABS },
  biblioteca: { novo: 'library', filhos: LIBRARY_TABS },
  reunioes: leaf('meetings'),
  ajustes: { novo: 'settings', filhos: SETTINGS_SECTIONS },
  loja: { novo: 'store', filhos: { habilidades: leaf('skills') } },
  convite: leaf('invite'),
  'redefinir-senha': leaf('reset-password'),
  parear: leaf('pair'),
  entrar: leaf('sign-in'),
  a: { novo: 'a', filhos: { '*': { novo: '*', filhos: AGENT_TABS } } },
}

function rewrite(segments: string[], tree: Tree): string[] {
  const [head, ...rest] = segments
  if (head === undefined) return segments
  const branch = Object.hasOwn(tree, head) ? tree[head] : tree['*']
  if (!branch) return segments
  const name = branch.novo === '*' ? head : branch.novo
  return [name, ...(branch.filhos ? rewrite(rest, branch.filhos) : rest)]
}

function rewritePath(path: string): string {
  const parts = path.split('/')
  const prefix = parts[1] === 'w' && parts.length > 2 ? parts.slice(0, 3) : parts.slice(0, 1)
  const rest = parts.slice(prefix.length)
  if (!rest.length) return path
  return [...prefix, ...rewrite(rest, TOP)].join('/')
}

export function currentPagePath(address: string): string {
  const cut = address.search(/[?#]/)
  const tail = cut === -1 ? '' : address.slice(cut)
  const head = cut === -1 ? address : address.slice(0, cut)
  const origin = /^https?:\/\/[^/]*/.exec(head)?.[0] ?? ''
  const path = head.slice(origin.length)
  if (!path.startsWith('/') || path.startsWith('//')) return address
  return `${origin}${rewritePath(path)}${tail}`
}

const PHONE: Tree = {
  agente: leaf('agent'),
  agentes: leaf('agents'),
  ajustes: leaf('settings'),
  caixa: leaf('inbox'),
  conversa: leaf('conversation'),
  entrar: leaf('sign-in'),
  tarefa: leaf('task'),
  tarefas: leaf('tasks'),
  tela: leaf('screen'),
}

export function currentPhonePath(address: string): string {
  const cut = address.search(/[?#]/)
  const tail = cut === -1 ? '' : address.slice(cut)
  const head = cut === -1 ? address : address.slice(0, cut)
  const scheme = /^[a-z][a-z0-9+.-]*:\/\//i.exec(head)?.[0] ?? ''
  if (/^https?:/i.test(scheme)) return address
  const rest = head.slice(scheme.length)
  const path = scheme && !rest.startsWith('/') ? `/${rest}` : rest
  if (!path.startsWith('/') || path.startsWith('//')) return address
  const rewritten = ['', ...rewrite(path.split('/').slice(1), PHONE)].join('/')
  return `${scheme}${scheme && !rest.startsWith('/') ? rewritten.slice(1) : rewritten}${tail}`
}
