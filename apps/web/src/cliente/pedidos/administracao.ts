import type {
  Agent,
  AppCatalog,
  BrainRules,
  BrotoEvent,
  Connection,
  ConnectionUsage,
  Delivery,
  Department,
  GithubSkillsPreview,
  HealthResponse,
  LoopResponse,
  Machine,
  ManagementChange,
  Memory,
  NoteChange,
  OperationPanel,
  Proposal,
  RegisteredOrder,
  ScreenState,
  Skill,
  TeamRole,
  UsageSummary,
  VaultItem,
  WikiPage,
} from '@broto/types'
import {
  type Caixa,
  type DadosHabilidade,
  type Ligacao,
  type MapaEquipe,
  type MudancaLote,
  type NovaConexao,
  type Nuvens,
  type Provedores,
  pede,
  type ResumoDeVolta,
  type UsoDia,
  type UsoEquipe,
  type UsoTela,
  w,
} from '../api'
import type { UsoDoPlano } from '../usoDoPlano'

export const apiAdministracao = {
  provedores: (ws: string) => pede<Provedores>('GET', w(ws, '/providers')),
  salvaSegredo: (ws: string, nome: string, valor: string) =>
    pede('PUT', w(ws, `/secrets/${nome}`), { valor }),
  apagaSegredo: (ws: string, nome: string) => pede('DELETE', w(ws, `/secrets/${nome}`)),
  uso: (ws: string, dias = 7) =>
    pede<{ agenteId: string; execucoes: number; entrada: number; saida: number }[]>(
      'GET',
      w(ws, `/usage?dias=${dias}`),
    ),
  auditoria: (ws: string, f: { desde?: number; ate?: number; ator?: string } = {}) =>
    pede<BrotoEvent[]>(
      'GET',
      w(
        ws,
        `/audit?${Object.entries(f)
          .filter(([, v]) => v !== undefined && v !== '')
          .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
          .join('&')}`,
      ),
    ),
  usoPlano: (ws: string) => pede<UsoDoPlano>('GET', w(ws, '/usage/plan')),
  usoDiario: (ws: string, dias = 30) => pede<UsoDia[]>('GET', w(ws, `/usage/daily?dias=${dias}`)),

  mudancas: (ws: string, alvo?: string) =>
    pede<ManagementChange[]>('GET', w(ws, `/changes${alvo ? `?alvo=${encodeURIComponent(alvo)}` : ''}`)),
  desfazMudanca: (ws: string, id: string) => pede<ManagementChange>('POST', w(ws, `/changes/${id}/undo`)),
  propostas: (ws: string) => pede<Proposal[]>('GET', w(ws, '/proposals')),
  aplicaProposta: (ws: string, id: string) => pede<Proposal>('POST', w(ws, `/proposals/${id}/apply`)),
  recusaProposta: (ws: string, id: string) => pede<Proposal>('POST', w(ws, `/proposals/${id}/reject`)),
  organizaMemoria: (ws: string, agenteId: string) =>
    pede<{ antes: number; depois: number; juntadas: number; removidas: number }>(
      'POST',
      w(ws, `/agents/${agenteId}/memory/organize`),
    ),
  detalheExecucao: (ws: string, id: string) =>
    pede<import('../respostas').DetalheDaExecucao>('GET', w(ws, `/runs/${id}/detail`)),
  memorias: (ws: string, agenteId: string) => pede<Memory[]>('GET', w(ws, `/agents/${agenteId}/memories`)),
  criaMemoria: (ws: string, agenteId: string, texto: string) =>
    pede<Memory>('POST', w(ws, `/agents/${agenteId}/memories`), { texto }),
  mudaMemoria: (ws: string, id: string, d: Partial<Pick<Memory, 'texto' | 'estado'>>) =>
    pede<Memory>('PATCH', w(ws, `/memories/${id}`), d),
  apagaMemoria: (ws: string, id: string) => pede('DELETE', w(ws, `/memories/${id}`)),

  habilidades: (ws: string) => pede<Skill[]>('GET', w(ws, '/skills')),
  criaHabilidade: (
    ws: string,
    d: Partial<DadosHabilidade> & Pick<DadosHabilidade, 'nome' | 'titulo' | 'instrucao'>,
  ) => pede<Skill>('POST', w(ws, '/skills'), d),
  mudaHabilidade: (ws: string, id: string, d: Partial<DadosHabilidade>) =>
    pede<Skill>('PATCH', w(ws, `/skills/${id}`), d),
  apagaHabilidade: (ws: string, id: string) => pede('DELETE', w(ws, `/skills/${id}`)),
  importaSkill: (ws: string, texto: string) => pede<Skill>('POST', w(ws, '/skills/import'), { texto }),
  previaSkillsGithub: (ws: string, url: string) =>
    pede<GithubSkillsPreview>('POST', w(ws, '/skills/github/preview'), { url }),
  importaSkillsGithub: (ws: string, url: string, caminhos: string[]) =>
    pede<{ criadas: Skill[]; puladas: { nome: string; motivo: string }[] }>(
      'POST',
      w(ws, '/skills/github/import'),
      { url, caminhos },
    ),
  maquinas: (ws: string) => pede<Machine[]>('GET', w(ws, '/machines')),
  nuvens: (ws: string) => pede<Nuvens>('GET', w(ws, '/clouds')),
  precosNuvem: (ws: string, provedor: string) =>
    pede<Record<string, number>>('GET', w(ws, `/clouds/${provedor}/prices`)),
  criaMaquina: (
    ws: string,
    d: {
      nome: string
      tipo: Machine['tipo']
      provedor?: string
      regiao?: string
      tamanho?: string
    },
  ) => pede<{ maquina: Machine; token?: string; comando?: string }>('POST', w(ws, '/machines'), d),
  novoTokenMaquina: (ws: string, id: string) =>
    pede<{ token: string; comando: string }>('POST', w(ws, `/machines/${id}/token`)),
  mudaMaquina: (ws: string, id: string, d: { nome: string }) =>
    pede<Machine>('PATCH', w(ws, `/machines/${id}`), d),
  apagaMaquina: (ws: string, id: string) => pede('DELETE', w(ws, `/machines/${id}`)),
  saudeMaquina: (ws: string, id: string) => pede<HealthResponse>('GET', w(ws, `/machines/${id}/health`)),
  reiniciaMaquina: (ws: string, id: string) => pede('POST', w(ws, `/machines/${id}/restart`)),
  registroMaquina: (ws: string, id: string) =>
    pede<{ eventos: BrotoEvent[]; ordens: RegisteredOrder[] }>('GET', w(ws, `/machines/${id}/log`)),
  estadoTela: (ws: string, maquina: string, agente: string) =>
    pede<ScreenState>('GET', w(ws, `/machines/${maquina}/screen/${agente}`)),
  usoTela: (ws: string, maquina: string, agente: string) =>
    pede<UsoTela>('GET', w(ws, `/machines/${maquina}/screen/${agente}/usage`)),
  urlFotoTela: (ws: string, maquina: string, agente: string) =>
    `/api/w/${ws}/machines/${maquina}/screen/${agente}/photo?t=${Date.now()}`,
  urlMiniaturaTela: (ws: string, maquina: string, agente: string, largura = 480) =>
    `/api/w/${ws}/machines/${maquina}/screen/${agente}/thumbnail?largura=${largura}&t=${Date.now()}`,
  urlTelaAoVivo: (ws: string, maquina: string, agente: string, assumir: boolean) =>
    `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/w/${ws}/machines/${maquina}/screen/${agente}?modo=${assumir ? 'assumir' : 'assistir'}`,
  cofre: (ws: string) => pede<VaultItem[]>('GET', w(ws, '/vault')),
  criaItemCofre: (
    ws: string,
    d: Pick<VaultItem, 'tipo' | 'nome' | 'site' | 'usuario' | 'descricao' | 'agentes'> &
      Partial<Pick<VaultItem, 'expiraEm'>> & { valor: string },
  ) => pede<VaultItem>('POST', w(ws, '/vault'), d),
  mudaItemCofre: (
    ws: string,
    id: string,
    d: Partial<
      Pick<VaultItem, 'nome' | 'site' | 'usuario' | 'descricao' | 'agentes' | 'expiraEm'> & { valor: string }
    >,
  ) => pede<VaultItem>('PATCH', w(ws, `/vault/${id}`), d),
  historicoCofre: (ws: string, id: string) => pede<BrotoEvent[]>('GET', w(ws, `/vault/${id}/history`)),
  apagaItemCofre: (ws: string, id: string) => pede('DELETE', w(ws, `/vault/${id}`)),
  caixa: (ws: string) => pede<Caixa>('GET', w(ws, '/inbox')),
  operacao: (ws: string) => pede<OperationPanel>('GET', w(ws, '/operation')),
  lacoDoProjeto: (ws: string, repo: string) =>
    pede<LoopResponse>('GET', w(ws, `/operation/loop?repo=${encodeURIComponent(repo)}`)),
  caixaVista: (ws: string) => pede<Caixa>('POST', w(ws, '/inbox/viewed')),
  caixaArquiva: (ws: string, chaves: string[]) => pede<Caixa>('POST', w(ws, '/inbox/archive'), { chaves }),
  caixaDesarquiva: (ws: string, chaves: string[]) =>
    pede<Caixa>('POST', w(ws, '/inbox/unarchive'), { chaves }),
  resumo: (ws: string, dispositivo: string) =>
    pede<ResumoDeVolta>('GET', w(ws, `/summary?dispositivo=${encodeURIComponent(dispositivo)}`)),
  resumoVisita: (ws: string, dispositivo: string) => pede('POST', w(ws, '/summary/visit'), { dispositivo }),
  resumoDispensa: (ws: string, dispositivo: string) =>
    pede('POST', w(ws, '/summary/dismiss'), { dispositivo }),
  wiki: (ws: string) => pede<WikiPage[]>('GET', w(ws, '/wiki')),
  criaPagina: (
    ws: string,
    d: { titulo: string; corpo: string } & Partial<Pick<WikiPage, 'tipo' | 'resumo' | 'tags' | 'setorId'>>,
  ) => pede<WikiPage>('POST', w(ws, '/wiki'), d),
  mudaPagina: (ws: string, id: string, d: NoteChange) => pede<WikiPage>('PATCH', w(ws, `/wiki/${id}`), d),
  buscaCerebro: (ws: string, q: string, tipo?: string) =>
    pede<{ id: string; trecho: string }[]>(
      'GET',
      w(ws, `/brain/search?q=${encodeURIComponent(q)}${tipo ? `&tipo=${encodeURIComponent(tipo)}` : ''}`),
    ),
  revisaNota: (ws: string, id: string, acao: 'aceitar' | 'descartar') =>
    pede<WikiPage | { ok: true }>('POST', w(ws, `/wiki/${id}/review`), { acao }),
  confirmaNota: (ws: string, id: string) => pede<WikiPage>('POST', w(ws, `/wiki/${id}/confirm`)),
  exportaCerebro: (ws: string) =>
    pede<{ regras: BrainRules; arquivos: { caminho: string; conteudo: string }[] }>(
      'GET',
      w(ws, '/brain/export'),
    ),
  importaCerebro: (ws: string, arquivos: { caminho: string; conteudo: string }[]) =>
    pede<{ criadas: number; atualizadas: number; recusadas: { caminho: string; motivo: string }[] }>(
      'POST',
      w(ws, '/brain/import'),
      { arquivos },
    ),
  apagaPagina: (ws: string, id: string) => pede('DELETE', w(ws, `/wiki/${id}`)),

  fixaEntrega: (ws: string, id: string, fixada: boolean) =>
    pede<Delivery>('POST', w(ws, `/deliveries/${id}/pin`), { fixada }),
  conexoes: (ws: string) => pede<Connection[]>('GET', w(ws, '/connections')),
  catalogoApps: (ws: string) => pede<{ stdio: boolean; apps: AppCatalog[] }>('GET', w(ws, '/app-catalog')),
  criaConexao: (ws: string, d: NovaConexao) => pede<Ligacao>('POST', w(ws, '/connections'), d),
  mudaConexao: (
    ws: string,
    id: string,
    d: Partial<Pick<NovaConexao, 'nome' | 'url' | 'args' | 'token' | 'clienteId' | 'clienteSegredo'>> & {
      ligada?: boolean
    },
  ) => pede<Connection>('PATCH', w(ws, `/connections/${id}`), d),
  testaConexao: (ws: string, id: string) => pede<Ligacao>('POST', w(ws, `/connections/${id}/test`)),
  usosDasConexoes: (ws: string) => pede<Record<string, UsageSummary>>('GET', w(ws, '/connections/usages')),
  usosDaConexao: (ws: string, id: string) =>
    pede<ConnectionUsage[]>('GET', w(ws, `/connections/${id}/usages`)),
  marcaLeitura: (ws: string, id: string, nome: string, soLeitura: boolean, impressao: string) =>
    pede<Connection>('PUT', w(ws, `/connections/${id}/tools/${encodeURIComponent(nome)}/read`), {
      soLeitura,
      impressao,
    }),
  reconectaConexao: (
    ws: string,
    id: string,
    d: Pick<NovaConexao, 'token' | 'email' | 'clienteId' | 'clienteSegredo' | 'cabecalhos'>,
  ) => pede<Ligacao>('POST', w(ws, `/connections/${id}/reconnect`), d),
  apagaConexao: (ws: string, id: string) => pede('DELETE', w(ws, `/connections/${id}`)),

  modelosDeTime: (ws: string) => pede<{ names: string[] }>('GET', w(ws, '/team-templates')),
  criaTime: (
    ws: string,
    id: string,
    d: { department: string; members: { template: string; name: string; role?: string }[] },
  ) => pede<{ names: string[] }>('POST', w(ws, `/team-templates/${id}`), d),
  criaSetor: (
    ws: string,
    d: Pick<Department, 'nome'> & Partial<Pick<Department, 'cor' | 'responsavelId'>> & { agentes?: string[] },
  ) => pede<Department>('POST', w(ws, '/departments'), d),
  mudaSetor: (
    ws: string,
    id: string,
    d: Partial<
      Pick<Department, 'nome' | 'cor' | 'responsavelId' | 'substitutoId' | 'supervisorId' | 'autonomia'>
    >,
  ) => pede<Department>('PATCH', w(ws, `/departments/${id}`), d),
  ordenaSetores: (ws: string, ids: string[]) =>
    pede<Department[]>('POST', w(ws, '/departments/order'), { ids }),
  apagaSetor: (ws: string, id: string) => pede('DELETE', w(ws, `/departments/${id}`)),
  lote: (ws: string, itens: MudancaLote[]) =>
    pede<{ feitos: Agent[]; recusados: { id: string; nome: string; motivo: string }[] }>(
      'POST',
      w(ws, '/agents/batch'),
      { itens },
    ),
  criaCargoTime: (
    ws: string,
    d: Pick<TeamRole, 'nome'> & Partial<Pick<TeamRole, 'cor' | 'descricao' | 'permissoes'>>,
  ) => pede<TeamRole>('POST', w(ws, '/roles'), d),
  mudaCargoTime: (
    ws: string,
    id: string,
    d: Partial<Pick<TeamRole, 'nome' | 'cor' | 'descricao' | 'permissoes'>>,
  ) => pede<TeamRole>('PATCH', w(ws, `/roles/${id}`), d),
  apagaCargoTime: (ws: string, id: string) => pede('DELETE', w(ws, `/roles/${id}`)),
  mapa: (ws: string) => pede<MapaEquipe>('GET', w(ws, '/team/map')),
  moveNoMapa: (ws: string, d: { agenteId: string; de: string | null; para: string | null }) =>
    pede('POST', w(ws, '/team/map/move'), d),
  usoEquipe: (ws: string, dias = 0) =>
    pede<UsoEquipe>('GET', w(ws, `/team/usage${dias ? `?dias=${dias}` : ''}`)),
}
