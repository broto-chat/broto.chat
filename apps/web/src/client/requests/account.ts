import type {
  GithubClaudeCode,
  InboxHealthServer,
  Invite,
  OwnCompanyLogin,
  Person,
  Preferences,
  Provider,
  Role,
  Scope,
  Session,
  TeamPlanItem,
  UpdateState,
  Workspace,
} from '@broto/types'
import { translate } from '@broto/types'
import {
  type Account,
  ApiError,
  api,
  type Member,
  type PasswordChanged,
  pede,
  type ServerOccupancy,
  type TeamPreview,
  type WsWithRole,
  w,
} from '../api'

async function saveDownload(address: string, fallback: string) {
  const r = await fetch(address, { credentials: 'same-origin' })
  if (!r.ok) throw new ApiError(r.status, translate('client.downloadFailed'))
  const name = /filename\*=UTF-8''([^;]+)|filename="([^"]+)"/.exec(r.headers.get('content-disposition') ?? '')
  const url = URL.createObjectURL(await r.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = decodeURIComponent(name?.[1] ?? name?.[2] ?? fallback)
  a.click()
  URL.revokeObjectURL(url)
  return r
}

export const apiAccount = {
  infoServidor: () =>
    pede<{ ok: boolean; app: string; versao: string; publico: string | null }>('GET', '/health'),
  conta: () => pede<Account>('GET', '/account'),
  atualizacao: () => pede<UpdateState>('GET', '/server/update'),
  procuraAtualizacao: () => pede<UpdateState>('POST', '/server/update/check'),
  aplicaAtualizacao: () => pede<UpdateState>('POST', '/server/update/apply'),
  saudeServidor: (ws: string) => pede<InboxHealthServer>('GET', w(ws, '/server/health')),
  copiaServidor: () => pede<{ destino: string }>('POST', '/server/backup'),
  discoServidor: () => pede<ServerOccupancy>('GET', '/server/disk'),
  apagaCopiasAntigas: () => pede<{ apagadas: number; bytes: number }>('POST', '/server/disk/old-backups'),
  notasVersao: () => pede<import('@broto/types/versions').VersionNotes>('GET', '/conta/notas-versao'),
  vistoNotasVersao: () => pede<{ ok: boolean }>('POST', '/account/release-notes/viewed'),
  mudaAtualizacao: (automatic: boolean) =>
    pede<UpdateState>('PATCH', '/server/update', { automatica: automatic }),
  relataErro: (ws: string, d: { tipo: string; mensagem: string; pilha?: string; onde?: string }) =>
    pede<{ ok: boolean }>('POST', w(ws, '/errors'), d),
  cadastro: (d: { nome: string; email: string; senha: string; workspace?: string; convite?: string }) =>
    pede<Account>('POST', '/account/signup', d),
  entrar: (d: { email: string; senha: string; codigo?: string }) =>
    pede<Account>('POST', '/account/sign-in', d),
  sair: () => pede('POST', '/account/sign-out'),
  esqueciSenha: (email: string) =>
    pede<{ ok: boolean; texto: string; email: boolean }>('POST', '/account/forgot', { email }),
  redefineSenha: (token: string, password: string) =>
    pede<{ ok: boolean }>('POST', '/account/reset', { token, senha: password }),
  entradaLocalDisponivel: () => pede<{ disponivel: boolean }>('GET', '/account/sign-in-this-computer'),
  entraNesteComputador: (ticket: string) =>
    pede<Account>('POST', '/account/sign-in-this-computer', { bilhete: ticket }),
  mudaConta: (d: { nome?: string; foto?: string | null; idioma?: Person['idioma'] }) =>
    pede<Person>('PATCH', '/account', d),
  mudaSenha: (current: string, fresh: string, extra: { codigo?: string; apagarTokens?: boolean } = {}) =>
    pede<PasswordChanged>('POST', '/account/password', { atual: current, nova: fresh, ...extra }),
  emiteParearCelular: () =>
    pede<{ bilhete: string; url: string; validadeS: number }>('POST', '/account/pair-phone'),
  veParearCelular: (ticket: string) =>
    pede<{ nome: string; dispositivo: string; restaS: number }>('POST', '/account/pair-phone/view', {
      bilhete: ticket,
    }),
  entraParearCelular: (ticket: string) =>
    pede<Account>('POST', '/account/pair-phone/sign-in', { bilhete: ticket }),
  chavePush: () => pede<{ chave: string }>('GET', '/push/key'),
  inscrevePush: (d: { endpoint: string; keys: { p256dh: string; auth: string }; nome: string }) =>
    pede<{ ok: boolean }>('POST', '/push/subscriptions', d),
  renovaPush: (endpoint: string) => pede<{ ok: boolean }>('POST', '/push/subscriptions/renew', { endpoint }),
  aparelhosPush: () =>
    pede<{ aparelhos: { id: string; nome: string; app: boolean; criadoEm: number }[] }>(
      'GET',
      '/push/subscriptions',
    ),
  tiraPush: (id: string) => pede<{ ok: boolean }>('DELETE', `/push/subscriptions/${id}`),
  desligaPush: (endpoint: string) => pede<{ ok: boolean }>('DELETE', '/push/subscriptions', { endpoint }),
  testaPush: () => pede<{ ok: boolean; aparelhos: number; enviados: number }>('POST', '/push/test'),
  sessoes: () => pede<Session[]>('GET', '/account/sessions'),
  fechaSessao: (id: string) => pede('DELETE', `/account/sessions/${id}`),
  criaToken: (name: string) =>
    pede<{ token: string; urlInsegura?: boolean }>('POST', '/account/tokens', { nome: name }),
  iniciaDoisFatores: () => pede<{ segredo: string; link: string }>('POST', '/account/two-factor/start'),
  ligaDoisFatores: (secret: string, code: string) =>
    pede<Person>('POST', '/account/two-factor/enable', { segredo: secret, codigo: code }),
  desligaDoisFatores: (password: string, code: string) =>
    pede<Person>('POST', '/account/two-factor/disable', { senha: password, codigo: code }),
  criaWorkspace: (name: string) => pede<Workspace>('POST', '/workspaces', { nome: name }),
  convite: (token: string) =>
    pede<{ workspace: string; email: string; cargo: Role }>('GET', `/invite/${token}`),
  aceitaConvite: (token: string) =>
    pede<{ workspaceId: string; workspaces: WsWithRole[] }>('POST', `/invite/${token}/accept`),

  pessoas: (ws: string) =>
    pede<{ membros: Member[]; convites: Invite[]; email: boolean }>('GET', w(ws, '/people')),
  convida: (ws: string, email: string, role: 'admin' | 'member') =>
    pede<{ convite: Invite; link: string; enviado: boolean }>('POST', w(ws, '/invites'), {
      email,
      cargo: role,
    }),
  cancelaConvite: (ws: string, id: string) => pede('DELETE', w(ws, `/invites/${id}`)),
  mudaCargo: (ws: string, person: string, role: Role) =>
    pede<Member[]>('PATCH', w(ws, `/members/${person}`), { cargo: role }),
  mudaCargosDe: (ws: string, person: string, roles: string[]) =>
    pede<Member[]>('PATCH', w(ws, `/members/${person}`), { cargos: roles }),
  mudaVisao: (ws: string, person: string, d: { setores?: string[]; escopo?: Scope | null }) =>
    pede<Member[]>('PATCH', w(ws, `/members/${person}`), d),
  companyLogin: (ws: string) => pede<OwnCompanyLogin>('GET', `/sso/${ws}/link`),
  connectCompanyLogin: (ws: string) => pede<{ url: string }>('POST', `/sso/${ws}/link`),
  sso: (ws: string) =>
    pede<{ segredoGuardado: boolean; volta: string; entrar: string }>('GET', w(ws, '/sso')),
  ssoSegredo: (ws: string, value: string) =>
    pede<{ segredoGuardado: boolean }>('PUT', w(ws, '/sso/secret'), { valor: value }),
  ssoTesta: (ws: string, issuer: string) =>
    pede<{ ok: boolean; emissor?: string; erro?: string }>('POST', w(ws, '/sso/test'), { emissor: issuer }),
  scim: (ws: string) =>
    pede<{ url: string; token: { criadoEm: number; usadoEm: number | null } | null }>('GET', w(ws, '/scim')),
  scimToken: (ws: string) => pede<{ token: string; url: string }>('POST', w(ws, '/scim/token')),
  scimRevoga: (ws: string) => pede('DELETE', w(ws, '/scim/token')),
  ssoDescobre: (email: string) =>
    pede<{ id: string; nome: string; exigir: boolean }[]>(
      'GET',
      `/sso/discover?email=${encodeURIComponent(email)}`,
    ),
  tiraDoTime: (ws: string, person: string) => pede('DELETE', w(ws, `/members/${person}`)),
  preferencias: (ws: string) => pede<Preferences>('GET', w(ws, '/preferences')),
  salvaPreferencias: (ws: string, p: Preferences) => pede<Preferences>('PUT', w(ws, '/preferences'), p),
  urlExportar: (ws: string) => `/api${w(ws, '/export')}`,
  urlExportaConversa: (ws: string, conversationId: string, threadId?: string) =>
    `/api${w(ws, `/conversations/${conversationId}/export`)}${threadId ? `?thread=${encodeURIComponent(threadId)}` : ''}`,
  baixaConversa: async (ws: string, conversationId: string, threadId?: string) => {
    await saveDownload(api.urlExportaConversa(ws, conversationId, threadId), 'conversa.md')
  },
  urlRelatorioErros: (ws: string) => `/api${w(ws, '/errors/report')}`,
  previaTime: (ws: string, file: unknown, choice?: string[]) =>
    pede<TeamPreview>('POST', w(ws, '/team/preview'), {
      arquivo: file,
      ...(choice ? { escolha: choice } : {}),
    }),
  claudeCodeDoGithub: (ws: string, url: string) =>
    pede<GithubClaudeCode>('POST', w(ws, '/team/claude-code/github'), { url }),
  importaTime: (
    ws: string,
    file: unknown,
    choice: string[],
    brain?: { provedor: Provider; modelo: string },
  ) =>
    pede<{ itens: TeamPlanItem[]; contagem: Record<string, number> }>('POST', w(ws, '/team/import'), {
      arquivo: file,
      escolha: choice,
      ...(brain ? { cerebro: brain } : {}),
    }),
  timesImportados: (ws: string) =>
    pede<{ pacotes: { app: string; ref: string; tipo: string; n: number; em: number }[] }>(
      'GET',
      w(ws, '/team/imported'),
    ),
  baixaTime: async (ws: string) => {
    const r = await saveDownload(`/api${w(ws, '/team/export')}`, 'time.broto.json')
    return Number(r.headers.get('x-broto-hidden')) || 0
  },
  apagaWorkspace: (ws: string, confirma: string) => pede('DELETE', w(ws), { confirma }),
}
