import type {
  Cargo,
  ClaudeCodeDoGithub,
  Convite,
  Escopo,
  EstadoAtualizacao,
  ItemDoPlano,
  Pessoa,
  Preferencias,
  Provedor,
  SaudeServidor,
  Sessao,
  Workspace,
} from '@broto/tipos'
import { traduz } from '@broto/tipos'
import {
  api,
  type Conta,
  ErroApi,
  type Membro,
  type OcupacaoServidor,
  type PreviaTime,
  pede,
  type SenhaTrocada,
  type WsComCargo,
  w,
} from '../api'

export const apiConta = {
  infoServidor: () =>
    pede<{ ok: boolean; app: string; versao: string; publico: string | null }>('GET', '/health'),
  conta: () => pede<Conta>('GET', '/account'),
  atualizacao: () => pede<EstadoAtualizacao>('GET', '/server/update'),
  procuraAtualizacao: () => pede<EstadoAtualizacao>('POST', '/server/update/check'),
  aplicaAtualizacao: () => pede<EstadoAtualizacao>('POST', '/server/update/apply'),
  saudeServidor: (ws: string) => pede<SaudeServidor>('GET', w(ws, '/server/health')),
  copiaServidor: () => pede<{ destino: string }>('POST', '/server/backup'),
  discoServidor: () => pede<OcupacaoServidor>('GET', '/server/disk'),
  apagaCopiasAntigas: () => pede<{ apagadas: number; bytes: number }>('POST', '/server/disk/old-backups'),
  notasVersao: () => pede<import('@broto/tipos/versoes').NotasDaVersao>('GET', '/conta/notas-versao'),
  vistoNotasVersao: () => pede<{ ok: boolean }>('POST', '/account/release-notes/viewed'),
  mudaAtualizacao: (automatica: boolean) =>
    pede<EstadoAtualizacao>('PATCH', '/server/update', { automatica }),
  relataErro: (ws: string, d: { tipo: string; mensagem: string; pilha?: string; onde?: string }) =>
    pede<{ ok: boolean }>('POST', w(ws, '/errors'), d),
  cadastro: (d: { nome: string; email: string; senha: string; workspace?: string; convite?: string }) =>
    pede<Conta>('POST', '/account/signup', d),
  entrar: (d: { email: string; senha: string; codigo?: string }) =>
    pede<Conta>('POST', '/account/sign-in', d),
  sair: () => pede('POST', '/account/sign-out'),
  esqueciSenha: (email: string) =>
    pede<{ ok: boolean; texto: string; email: boolean }>('POST', '/account/forgot', { email }),
  redefineSenha: (token: string, senha: string) =>
    pede<{ ok: boolean }>('POST', '/account/reset', { token, senha }),
  entradaLocalDisponivel: () => pede<{ disponivel: boolean }>('GET', '/account/sign-in-this-computer'),
  entraNesteComputador: (bilhete: string) =>
    pede<Conta>('POST', '/account/sign-in-this-computer', { bilhete }),
  mudaConta: (d: { nome?: string; foto?: string | null; idioma?: Pessoa['idioma'] }) =>
    pede<Pessoa>('PATCH', '/account', d),
  mudaSenha: (atual: string, nova: string, extra: { codigo?: string; apagarTokens?: boolean } = {}) =>
    pede<SenhaTrocada>('POST', '/account/password', { atual, nova, ...extra }),
  emiteParearCelular: () =>
    pede<{ bilhete: string; url: string; validadeS: number }>('POST', '/account/pair-phone'),
  veParearCelular: (bilhete: string) =>
    pede<{ nome: string; dispositivo: string; restaS: number }>('POST', '/account/pair-phone/view', {
      bilhete,
    }),
  entraParearCelular: (bilhete: string) => pede<Conta>('POST', '/account/pair-phone/sign-in', { bilhete }),
  chavePush: () => pede<{ chave: string }>('GET', '/push/key'),
  inscrevePush: (d: { endpoint: string; keys: { p256dh: string; auth: string }; nome: string }) =>
    pede<{ ok: boolean }>('POST', '/push/subscriptions', d),
  aparelhosPush: () =>
    pede<{ aparelhos: { id: string; nome: string; app: boolean; criadoEm: number }[] }>(
      'GET',
      '/push/subscriptions',
    ),
  tiraPush: (id: string) => pede<{ ok: boolean }>('DELETE', `/push/subscriptions/${id}`),
  desligaPush: (endpoint: string) => pede<{ ok: boolean }>('DELETE', '/push/subscriptions', { endpoint }),
  testaPush: () => pede<{ ok: boolean; aparelhos: number; enviados: number }>('POST', '/push/test'),
  sessoes: () => pede<Sessao[]>('GET', '/account/sessions'),
  fechaSessao: (id: string) => pede('DELETE', `/account/sessions/${id}`),
  criaToken: (nome: string) =>
    pede<{ token: string; urlInsegura?: boolean }>('POST', '/account/tokens', { nome }),
  iniciaDoisFatores: () => pede<{ segredo: string; link: string }>('POST', '/account/two-factor/start'),
  ligaDoisFatores: (segredo: string, codigo: string) =>
    pede<Pessoa>('POST', '/account/two-factor/enable', { segredo, codigo }),
  desligaDoisFatores: (senha: string, codigo: string) =>
    pede<Pessoa>('POST', '/account/two-factor/disable', { senha, codigo }),
  criaWorkspace: (nome: string) => pede<Workspace>('POST', '/workspaces', { nome }),
  convite: (token: string) =>
    pede<{ workspace: string; email: string; cargo: Cargo }>('GET', `/invite/${token}`),
  aceitaConvite: (token: string) =>
    pede<{ workspaceId: string; workspaces: WsComCargo[] }>('POST', `/invite/${token}/accept`),

  pessoas: (ws: string) =>
    pede<{ membros: Membro[]; convites: Convite[]; email: boolean }>('GET', w(ws, '/people')),
  convida: (ws: string, email: string, cargo: 'admin' | 'membro') =>
    pede<{ convite: Convite; link: string; enviado: boolean }>('POST', w(ws, '/invites'), { email, cargo }),
  cancelaConvite: (ws: string, id: string) => pede('DELETE', w(ws, `/invites/${id}`)),
  mudaCargo: (ws: string, pessoa: string, cargo: Cargo) =>
    pede<Membro[]>('PATCH', w(ws, `/members/${pessoa}`), { cargo }),
  mudaCargosDe: (ws: string, pessoa: string, cargos: string[]) =>
    pede<Membro[]>('PATCH', w(ws, `/members/${pessoa}`), { cargos }),
  mudaVisao: (ws: string, pessoa: string, d: { setores?: string[]; escopo?: Escopo | null }) =>
    pede<Membro[]>('PATCH', w(ws, `/members/${pessoa}`), d),
  sso: (ws: string) =>
    pede<{ segredoGuardado: boolean; volta: string; entrar: string }>('GET', w(ws, '/sso')),
  ssoSegredo: (ws: string, valor: string) =>
    pede<{ segredoGuardado: boolean }>('PUT', w(ws, '/sso/secret'), { valor }),
  ssoTesta: (ws: string, emissor: string) =>
    pede<{ ok: boolean; emissor?: string; erro?: string }>('POST', w(ws, '/sso/test'), { emissor }),
  scim: (ws: string) =>
    pede<{ url: string; token: { criadoEm: number; usadoEm: number | null } | null }>('GET', w(ws, '/scim')),
  scimToken: (ws: string) => pede<{ token: string; url: string }>('POST', w(ws, '/scim/token')),
  scimRevoga: (ws: string) => pede('DELETE', w(ws, '/scim/token')),
  ssoDescobre: (email: string) =>
    pede<{ id: string; nome: string; exigir: boolean }[]>(
      'GET',
      `/sso/discover?email=${encodeURIComponent(email)}`,
    ),
  tiraDoTime: (ws: string, pessoa: string) => pede('DELETE', w(ws, `/members/${pessoa}`)),
  preferencias: (ws: string) => pede<Preferencias>('GET', w(ws, '/preferences')),
  salvaPreferencias: (ws: string, p: Preferencias) => pede<Preferencias>('PUT', w(ws, '/preferences'), p),
  urlExportar: (ws: string) => `/api${w(ws, '/export')}`,
  urlExportaConversa: (ws: string, conversaId: string, threadId?: string) =>
    `/api${w(ws, `/conversations/${conversaId}/export`)}${threadId ? `?thread=${encodeURIComponent(threadId)}` : ''}`,
  baixaConversa: async (ws: string, conversaId: string, threadId?: string) => {
    const r = await fetch(api.urlExportaConversa(ws, conversaId, threadId), { credentials: 'same-origin' })
    if (!r.ok) throw new ErroApi(r.status, traduz('client.downloadFailed'))
    const nome = /filename\*=UTF-8''([^;]+)/.exec(r.headers.get('content-disposition') ?? '')?.[1]
    const url = URL.createObjectURL(await r.blob())
    const a = document.createElement('a')
    a.href = url
    a.download = nome ? decodeURIComponent(nome) : 'conversa.md'
    a.click()
    URL.revokeObjectURL(url)
  },
  urlRelatorioErros: (ws: string) => `/api${w(ws, '/errors/report')}`,
  previaTime: (ws: string, arquivo: unknown, escolha?: string[]) =>
    pede<PreviaTime>('POST', w(ws, '/team/preview'), { arquivo, ...(escolha ? { escolha } : {}) }),
  claudeCodeDoGithub: (ws: string, url: string) =>
    pede<ClaudeCodeDoGithub>('POST', w(ws, '/team/claude-code/github'), { url }),
  importaTime: (
    ws: string,
    arquivo: unknown,
    escolha: string[],
    cerebro?: { provedor: Provedor; modelo: string },
  ) =>
    pede<{ itens: ItemDoPlano[]; contagem: Record<string, number> }>('POST', w(ws, '/team/import'), {
      arquivo,
      escolha,
      ...(cerebro ? { cerebro } : {}),
    }),
  timesImportados: (ws: string) =>
    pede<{ pacotes: { app: string; ref: string; tipo: string; n: number; em: number }[] }>(
      'GET',
      w(ws, '/team/imported'),
    ),
  urlExportarTime: (ws: string) => `/api${w(ws, '/team/export')}`,
  apagaWorkspace: (ws: string, confirma: string) => pede('DELETE', w(ws), { confirma }),
}
