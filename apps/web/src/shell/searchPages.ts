import type { Key } from '../common/i18n'

export interface SearchPage {
  name: Key
  route: string
  icon: string
  kind: Key
  alias?: Key
}

export const SIDEBAR_PAGES = [
  { chave: 'inicio', icon: 'inicio', label: 'shell.rail.home', route: '', name: 'shell.rail.home' },
  {
    chave: 'caixa',
    icon: 'caixa',
    label: 'shell.rail.inbox',
    route: '/inbox',
    name: 'shell.search.page.inbox',
  },
  {
    chave: 'trabalho',
    icon: 'tarefas',
    label: 'shell.rail.work',
    route: '/work',
    name: 'shell.rail.work',
    alias: 'shell.search.alias.work',
  },
  { chave: 'reunioes', icon: 'mic', label: 'meetings.title', route: '/meetings', name: 'meetings.title' },
  {
    chave: 'equipe',
    icon: 'pessoas',
    label: 'shell.rail.team',
    route: '/team',
    name: 'shell.rail.team',
    alias: 'shell.search.alias.team',
  },
  {
    chave: 'biblioteca',
    icon: 'biblioteca',
    label: 'shell.rail.library',
    route: '/library',
    name: 'shell.rail.library',
    alias: 'shell.search.alias.library',
  },
] satisfies (Omit<SearchPage, 'kind'> & { chave: string; label: Key })[]

const page = (name: Key, route: string, icon: string, kind: Key): SearchPage => ({ name, route, icon, kind })
const screen = (name: Key, route: string, icon: string) => page(name, route, icon, 'shell.search.kind.page')
const action = (name: Key, route: string, icon: string) => page(name, route, icon, 'shell.search.kind.action')
const setting = (name: Key, route: string, icon: string) =>
  page(name, route, icon, 'shell.search.kind.settings')

export const SEARCH_PAGES: SearchPage[] = [
  ...SIDEBAR_PAGES.map((p): SearchPage => ({ ...p, kind: 'shell.search.kind.page' })),
  screen('shell.search.page.routines', '/work/routines', 'relogio'),
  screen('shell.search.page.skills', '/library/skills', 'raio'),
  screen('shell.search.page.brain', '/library/wiki', 'wiki'),
  action('shell.search.page.newAgent', '/new', 'mais'),
  action('shell.search.page.connectApp', '/settings/apps', 'tomada'),
  action('shell.search.page.invite', '/settings/people', 'pessoas'),
  { ...setting('shell.search.page.settings', '/settings', 'ajustes'), alias: 'shell.search.alias.settings' },
  setting('shell.search.page.account', '/settings/account', 'usuario'),
  setting('shell.search.page.notifications', '/settings/notifications', 'sino'),
  setting('shell.search.page.ai', '/settings/ai', 'ia'),
  setting('shell.search.page.apps', '/settings/apps', 'tomada'),
  setting('shell.search.page.machines', '/settings/machines', 'computador'),
  setting('shell.search.page.vault', '/settings/vault', 'cadeado'),
  setting('shell.search.page.usage', '/settings/ai/usage', 'grafico'),
  setting('shell.search.page.people', '/settings/people', 'pessoas'),
  setting('shell.search.page.audit', '/settings/audit', 'historico'),
  setting('shell.search.page.overview', '/settings/overview', 'inicio'),
  setting('shell.search.page.identity', '/settings/workspace', 'grade'),
  setting('shell.search.page.agentDefaults', '/settings/behavior', 'bot'),
  setting('shell.search.page.data', '/settings/workspace', 'download'),
  setting('shell.search.page.where', '/settings/where', 'globo'),
]

const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

export function matchPages(pages: SearchPage[], term: string, t: (key: Key) => string) {
  const wanted = plain(term.trim())
  const found = pages.flatMap((page) => {
    const names = [t(page.name), ...(page.alias ? [t(page.alias)] : [])].map(plain)
    if (!names.some((n) => n.includes(wanted))) return []
    const direct = Boolean(wanted) && names.some((n) => n === wanted || n.startsWith(`${wanted} `))
    return [{ page, direct }]
  })
  return {
    pages: [...found].sort((a, b) => Number(b.direct) - Number(a.direct)).map((f) => f.page),
    direct: found.some((f) => f.direct),
  }
}
