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
  conta: () => pede<Conta>('GET', '/conta'),
  atualizacao: () => pede<EstadoAtualizacao>('GET', '/servidor/atualizacao'),
  procuraAtualizacao: () => pede<EstadoAtualizacao>('POST', '/servidor/atualizacao/procurar'),
  aplicaAtualizacao: () => pede<EstadoAtualizacao>('POST', '/servidor/atualizacao/aplicar'),
  saudeServidor: (ws: string) => pede<SaudeServidor>('GET', w(ws, '/servidor/saude')),
  copiaServidor: () => pede<{ destino: string }>('POST', '/servidor/copia'),
  discoServidor: () => pede<OcupacaoServidor>('GET', '/servidor/disco'),
  apagaCopiasAntigas: () =>
    pede<{ apagadas: number; bytes: number }>('POST', '/servidor/disco/copias-antigas'),
  notasVersao: () => pede<import('@broto/tipos/versoes').NotasDaVersao>('GET', '/conta/notas-versao'),
  vistoNotasVersao: () => pede<{ ok: boolean }>('POST', '/conta/notas-versao/visto'),
  mudaAtualizacao: (automatica: boolean) =>
    pede<EstadoAtualizacao>('PATCH', '/servidor/atualizacao', { automatica }),
  relataErro: (ws: string, d: { tipo: string; mensagem: string; onde?: string }) =>
    pede<{ ok: boolean }>('POST', w(ws, '/erros'), d),
  cadastro: (d: { nome: string; email: string; senha: string; workspace?: string; convite?: string }) =>
    pede<Conta>('POST', '/conta/cadastro', d),
  entrar: (d: { email: string; senha: string; codigo?: string }) => pede<Conta>('POST', '/conta/entrar', d),
  sair: () => pede('POST', '/conta/sair'),
  esqueciSenha: (email: string) =>
    pede<{ ok: boolean; texto: string; email: boolean }>('POST', '/conta/esqueci', { email }),
  redefineSenha: (token: string, senha: string) =>
    pede<{ ok: boolean }>('POST', '/conta/redefinir', { token, senha }),
  entradaLocalDisponivel: () => pede<{ disponivel: boolean }>('GET', '/conta/entrar-neste-computador'),
  entraNesteComputador: (bilhete: string) =>
    pede<Conta>('POST', '/conta/entrar-neste-computador', { bilhete }),
  mudaConta: (d: { nome?: string; foto?: string | null; idioma?: Pessoa['idioma'] }) =>
    pede<Pessoa>('PATCH', '/conta', d),
  mudaSenha: (atual: string, nova: string, extra: { codigo?: string; apagarTokens?: boolean } = {}) =>
    pede<SenhaTrocada>('POST', '/conta/senha', { atual, nova, ...extra }),
  emiteParearCelular: () =>
    pede<{ bilhete: string; url: string; validadeS: number }>('POST', '/conta/parear-celular'),
  veParearCelular: (bilhete: string) =>
    pede<{ nome: string; dispositivo: string; restaS: number }>('POST', '/conta/parear-celular/ver', {
      bilhete,
    }),
  entraParearCelular: (bilhete: string) => pede<Conta>('POST', '/conta/parear-celular/entrar', { bilhete }),
  chavePush: () => pede<{ chave: string }>('GET', '/push/chave'),
  inscrevePush: (d: { endpoint: string; keys: { p256dh: string; auth: string }; nome: string }) =>
    pede<{ ok: boolean }>('POST', '/push/inscricoes', d),
  aparelhosPush: () =>
    pede<{ aparelhos: { id: string; nome: string; app: boolean; criadoEm: number }[] }>(
      'GET',
      '/push/inscricoes',
    ),
  tiraPush: (id: string) => pede<{ ok: boolean }>('DELETE', `/push/inscricoes/${id}`),
  desligaPush: (endpoint: string) => pede<{ ok: boolean }>('DELETE', '/push/inscricoes', { endpoint }),
  testaPush: () => pede<{ ok: boolean; aparelhos: number; enviados: number }>('POST', '/push/teste'),
  sessoes: () => pede<Sessao[]>('GET', '/conta/sessoes'),
  fechaSessao: (id: string) => pede('DELETE', `/conta/sessoes/${id}`),
  criaToken: (nome: string) =>
    pede<{ token: string; urlInsegura?: boolean }>('POST', '/conta/tokens', { nome }),
  iniciaDoisFatores: () => pede<{ segredo: string; link: string }>('POST', '/conta/dois-fatores/iniciar'),
  ligaDoisFatores: (segredo: string, codigo: string) =>
    pede<Pessoa>('POST', '/conta/dois-fatores/ligar', { segredo, codigo }),
  desligaDoisFatores: (senha: string, codigo: string) =>
    pede<Pessoa>('POST', '/conta/dois-fatores/desligar', { senha, codigo }),
  criaWorkspace: (nome: string) => pede<Workspace>('POST', '/workspaces', { nome }),
  convite: (token: string) =>
    pede<{ workspace: string; email: string; cargo: Cargo }>('GET', `/convite/${token}`),
  aceitaConvite: (token: string) =>
    pede<{ workspaceId: string; workspaces: WsComCargo[] }>('POST', `/convite/${token}/aceitar`),

  pessoas: (ws: string) =>
    pede<{ membros: Membro[]; convites: Convite[]; email: boolean }>('GET', w(ws, '/pessoas')),
  convida: (ws: string, email: string, cargo: 'admin' | 'membro') =>
    pede<{ convite: Convite; link: string; enviado: boolean }>('POST', w(ws, '/convites'), { email, cargo }),
  cancelaConvite: (ws: string, id: string) => pede('DELETE', w(ws, `/convites/${id}`)),
  mudaCargo: (ws: string, pessoa: string, cargo: Cargo) =>
    pede<Membro[]>('PATCH', w(ws, `/membros/${pessoa}`), { cargo }),
  mudaCargosDe: (ws: string, pessoa: string, cargos: string[]) =>
    pede<Membro[]>('PATCH', w(ws, `/membros/${pessoa}`), { cargos }),
  mudaVisao: (ws: string, pessoa: string, d: { setores?: string[]; escopo?: Escopo | null }) =>
    pede<Membro[]>('PATCH', w(ws, `/membros/${pessoa}`), d),
  sso: (ws: string) =>
    pede<{ segredoGuardado: boolean; volta: string; entrar: string }>('GET', w(ws, '/sso')),
  ssoSegredo: (ws: string, valor: string) =>
    pede<{ segredoGuardado: boolean }>('PUT', w(ws, '/sso/segredo'), { valor }),
  ssoTesta: (ws: string, emissor: string) =>
    pede<{ ok: boolean; emissor?: string; erro?: string }>('POST', w(ws, '/sso/testar'), { emissor }),
  scim: (ws: string) =>
    pede<{ url: string; token: { criadoEm: number; usadoEm: number | null } | null }>('GET', w(ws, '/scim')),
  scimToken: (ws: string) => pede<{ token: string; url: string }>('POST', w(ws, '/scim/token')),
  scimRevoga: (ws: string) => pede('DELETE', w(ws, '/scim/token')),
  ssoDescobre: (email: string) =>
    pede<{ id: string; nome: string; exigir: boolean }[]>(
      'GET',
      `/sso/descobrir?email=${encodeURIComponent(email)}`,
    ),
  tiraDoTime: (ws: string, pessoa: string) => pede('DELETE', w(ws, `/membros/${pessoa}`)),
  preferencias: (ws: string) => pede<Preferencias>('GET', w(ws, '/preferencias')),
  salvaPreferencias: (ws: string, p: Preferencias) => pede<Preferencias>('PUT', w(ws, '/preferencias'), p),
  urlExportar: (ws: string) => `/api${w(ws, '/exportar')}`,
  urlExportaConversa: (ws: string, conversaId: string, threadId?: string) =>
    `/api${w(ws, `/conversas/${conversaId}/exportar`)}${threadId ? `?thread=${encodeURIComponent(threadId)}` : ''}`,
  baixaConversa: async (ws: string, conversaId: string, threadId?: string) => {
    const r = await fetch(api.urlExportaConversa(ws, conversaId, threadId), { credentials: 'same-origin' })
    if (!r.ok) throw new ErroApi(r.status, 'Não deu para baixar. Tente de novo.')
    const nome = /filename\*=UTF-8''([^;]+)/.exec(r.headers.get('content-disposition') ?? '')?.[1]
    const url = URL.createObjectURL(await r.blob())
    const a = document.createElement('a')
    a.href = url
    a.download = nome ? decodeURIComponent(nome) : 'conversa.md'
    a.click()
    URL.revokeObjectURL(url)
  },
  urlRelatorioErros: (ws: string) => `/api${w(ws, '/erros/relatorio')}`,
  previaTime: (ws: string, arquivo: unknown, escolha?: string[]) =>
    pede<PreviaTime>('POST', w(ws, '/time/previa'), { arquivo, ...(escolha ? { escolha } : {}) }),
  claudeCodeDoGithub: (ws: string, url: string) =>
    pede<ClaudeCodeDoGithub>('POST', w(ws, '/time/claude-code/github'), { url }),
  importaTime: (
    ws: string,
    arquivo: unknown,
    escolha: string[],
    cerebro?: { provedor: Provedor; modelo: string },
  ) =>
    pede<{ itens: ItemDoPlano[]; contagem: Record<string, number> }>('POST', w(ws, '/time/importar'), {
      arquivo,
      escolha,
      ...(cerebro ? { cerebro } : {}),
    }),
  timesImportados: (ws: string) =>
    pede<{ pacotes: { app: string; ref: string; tipo: string; n: number; em: number }[] }>(
      'GET',
      w(ws, '/time/importados'),
    ),
  urlExportarTime: (ws: string) => `/api${w(ws, '/time/exportar')}`,
  apagaWorkspace: (ws: string, confirma: string) => pede('DELETE', w(ws), { confirma }),
}
