import type {
  Agent,
  AppCatalog,
  BrainRules,
  BrotoEvent,
  Connection,
  ConnectionUsage,
  Delivery,
  Department,
  GithubSkillChoice,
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
  SkillToActivate,
  TeamRole,
  UsageSummary,
  VaultItem,
  WikiPage,
} from '@broto/types'
import {
  type BatchChange,
  type Call,
  type Clouds,
  type DayUsage,
  type Inbox,
  type NewConnection,
  type Providers,
  pede,
  type RollbackSummary,
  type ScreenUsage,
  type SkillData,
  type TeamMap,
  type TeamUsage,
  w,
} from '../api'
import type { PlanUsage, UsageLine } from '../planUsage'

export const apiAdministration = {
  provedores: (ws: string) => pede<Providers>('GET', w(ws, '/providers')),
  salvaSegredo: (ws: string, name: string, value: string) =>
    pede('PUT', w(ws, `/secrets/${name}`), { valor: value }),
  apagaSegredo: (ws: string, name: string) => pede('DELETE', w(ws, `/secrets/${name}`)),
  uso: (ws: string, days = 7) =>
    pede<{ agenteId: string; execucoes: number; entrada: number; saida: number }[]>(
      'GET',
      w(ws, `/usage?dias=${days}`),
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
  usoPlano: (ws: string) => pede<PlanUsage>('GET', w(ws, '/usage/plan')),
  usoAgregado: (ws: string, days = 7) =>
    pede<{ linhas: UsageLine[] }>('GET', w(ws, `/usage/aggregate?dias=${days}`)),
  usoDiario: (ws: string, days = 30) => pede<DayUsage[]>('GET', w(ws, `/usage/daily?dias=${days}`)),

  mudancas: (ws: string, target?: string) =>
    pede<ManagementChange[]>('GET', w(ws, `/changes${target ? `?alvo=${encodeURIComponent(target)}` : ''}`)),
  desfazMudanca: (ws: string, id: string) => pede<ManagementChange>('POST', w(ws, `/changes/${id}/undo`)),
  propostas: (ws: string) => pede<Proposal[]>('GET', w(ws, '/proposals')),
  aplicaProposta: (ws: string, id: string) => pede<Proposal>('POST', w(ws, `/proposals/${id}/apply`)),
  recusaProposta: (ws: string, id: string) => pede<Proposal>('POST', w(ws, `/proposals/${id}/reject`)),
  organizaMemoria: (ws: string, agentId: string) =>
    pede<{ antes: number; depois: number; juntadas: number; removidas: number }>(
      'POST',
      w(ws, `/agents/${agentId}/memory/organize`),
    ),
  detalheExecucao: (ws: string, id: string) =>
    pede<import('../responses').RunDetails>('GET', w(ws, `/runs/${id}/detail`)),
  memorias: (ws: string, agentId: string) => pede<Memory[]>('GET', w(ws, `/agents/${agentId}/memories`)),
  criaMemoria: (ws: string, agentId: string, text: string) =>
    pede<Memory>('POST', w(ws, `/agents/${agentId}/memories`), { texto: text }),
  mudaMemoria: (ws: string, id: string, d: Partial<Pick<Memory, 'texto' | 'estado'>>) =>
    pede<Memory>('PATCH', w(ws, `/memories/${id}`), d),
  apagaMemoria: (ws: string, id: string) => pede('DELETE', w(ws, `/memories/${id}`)),

  habilidades: (ws: string) => pede<Skill[]>('GET', w(ws, '/skills')),
  criaHabilidade: (ws: string, d: Partial<SkillData> & Pick<SkillData, 'nome' | 'titulo' | 'instrucao'>) =>
    pede<Skill>('POST', w(ws, '/skills'), d),
  mudaHabilidade: (ws: string, id: string, d: Partial<SkillData>) =>
    pede<Skill>('PATCH', w(ws, `/skills/${id}`), d),
  apagaHabilidade: (ws: string, id: string) => pede('DELETE', w(ws, `/skills/${id}`)),
  importaSkill: (ws: string, text: string) => pede<Skill>('POST', w(ws, '/skills/import'), { texto: text }),
  previaSkillsGithub: (ws: string, url: string) =>
    pede<GithubSkillsPreview>('POST', w(ws, '/skills/github/preview'), { url }),
  importaSkillsGithub: (ws: string, url: string, sha: string, skills: GithubSkillChoice[]) =>
    pede<{ criadas: Skill[]; puladas: { nome: string; motivo: string }[] }>(
      'POST',
      w(ws, '/skills/github/import'),
      { url, sha, skills },
    ),
  revisaoHabilidade: (ws: string, id: string) => pede<SkillToActivate>('GET', w(ws, `/skills/${id}/review`)),
  ativaHabilidade: (ws: string, id: string, read: string) =>
    pede<Skill>('POST', w(ws, `/skills/${id}/activate`), { confirmo: true, lida: read }),
  maquinas: (ws: string) => pede<Machine[]>('GET', w(ws, '/machines')),
  nuvens: (ws: string) => pede<Clouds>('GET', w(ws, '/clouds')),
  precosNuvem: (ws: string, provider: string) =>
    pede<Record<string, number>>('GET', w(ws, `/clouds/${provider}/prices`)),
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
  estadoTela: (ws: string, machine: string, agent: string) =>
    pede<ScreenState>('GET', w(ws, `/machines/${machine}/screen/${agent}`)),
  usoTela: (ws: string, machine: string, agent: string) =>
    pede<ScreenUsage>('GET', w(ws, `/machines/${machine}/screen/${agent}/usage`)),
  urlFotoTela: (ws: string, machine: string, agent: string) =>
    `/api/w/${ws}/machines/${machine}/screen/${agent}/photo?t=${Date.now()}`,
  urlMiniaturaTela: (ws: string, machine: string, agent: string, width = 480) =>
    `/api/w/${ws}/machines/${machine}/screen/${agent}/thumbnail?largura=${width}&t=${Date.now()}`,
  urlTelaAoVivo: (ws: string, machine: string, agent: string, assume: boolean) =>
    `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/w/${ws}/machines/${machine}/screen/${agent}?modo=${assume ? 'assumir' : 'assistir'}`,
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
  caixa: (ws: string) => pede<Inbox>('GET', w(ws, '/inbox')),
  operacao: (ws: string) => pede<OperationPanel>('GET', w(ws, '/operation')),
  lacoDoProjeto: (ws: string, repo: string) =>
    pede<LoopResponse>('GET', w(ws, `/operation/loop?repo=${encodeURIComponent(repo)}`)),
  caixaVista: (ws: string) => pede<Inbox>('POST', w(ws, '/inbox/viewed')),
  caixaArquiva: (ws: string, keys: string[]) =>
    pede<Inbox>('POST', w(ws, '/inbox/archive'), { chaves: keys }),
  caixaDesarquiva: (ws: string, keys: string[]) =>
    pede<Inbox>('POST', w(ws, '/inbox/unarchive'), { chaves: keys }),
  resumo: (ws: string, device: string) =>
    pede<RollbackSummary>('GET', w(ws, `/summary?dispositivo=${encodeURIComponent(device)}`)),
  resumoVisita: (ws: string, device: string) =>
    pede('POST', w(ws, '/summary/visit'), { dispositivo: device }),
  resumoDispensa: (ws: string, device: string) =>
    pede('POST', w(ws, '/summary/dismiss'), { dispositivo: device }),
  wiki: (ws: string) => pede<WikiPage[]>('GET', w(ws, '/wiki')),
  criaPagina: (
    ws: string,
    d: { titulo: string; corpo: string } & Partial<Pick<WikiPage, 'tipo' | 'resumo' | 'tags' | 'setorId'>>,
  ) => pede<WikiPage>('POST', w(ws, '/wiki'), d),
  mudaPagina: (ws: string, id: string, d: NoteChange) => pede<WikiPage>('PATCH', w(ws, `/wiki/${id}`), d),
  buscaCerebro: (ws: string, q: string, type?: string) =>
    pede<{ id: string; trecho: string }[]>(
      'GET',
      w(ws, `/brain/search?q=${encodeURIComponent(q)}${type ? `&tipo=${encodeURIComponent(type)}` : ''}`),
    ),
  revisaNota: (ws: string, id: string, action: 'aceitar' | 'descartar') =>
    pede<WikiPage | { ok: true }>('POST', w(ws, `/wiki/${id}/review`), { acao: action }),
  confirmaNota: (ws: string, id: string) => pede<WikiPage>('POST', w(ws, `/wiki/${id}/confirm`)),
  exportaCerebro: (ws: string) =>
    pede<{ regras: BrainRules; arquivos: { caminho: string; conteudo: string }[] }>(
      'GET',
      w(ws, '/brain/export'),
    ),
  importaCerebro: (ws: string, files: { caminho: string; conteudo: string }[]) =>
    pede<{ criadas: number; atualizadas: number; recusadas: { caminho: string; motivo: string }[] }>(
      'POST',
      w(ws, '/brain/import'),
      { arquivos: files },
    ),
  apagaPagina: (ws: string, id: string) => pede('DELETE', w(ws, `/wiki/${id}`)),

  fixaEntrega: (ws: string, id: string, pinned: boolean) =>
    pede<Delivery>('POST', w(ws, `/deliveries/${id}/pin`), { fixada: pinned }),
  conexoes: (ws: string) => pede<Connection[]>('GET', w(ws, '/connections')),
  catalogoApps: (ws: string) => pede<{ stdio: boolean; apps: AppCatalog[] }>('GET', w(ws, '/app-catalog')),
  criaConexao: (ws: string, d: NewConnection) => pede<Call>('POST', w(ws, '/connections'), d),
  mudaConexao: (
    ws: string,
    id: string,
    d: Partial<Pick<NewConnection, 'nome' | 'url' | 'args' | 'token' | 'clienteId' | 'clienteSegredo'>> & {
      ligada?: boolean
    },
  ) => pede<Connection>('PATCH', w(ws, `/connections/${id}`), d),
  testaConexao: (ws: string, id: string) => pede<Call>('POST', w(ws, `/connections/${id}/test`)),
  usosDasConexoes: (ws: string) => pede<Record<string, UsageSummary>>('GET', w(ws, '/connections/usages')),
  usosDaConexao: (ws: string, id: string) =>
    pede<ConnectionUsage[]>('GET', w(ws, `/connections/${id}/usages`)),
  marcaLeitura: (ws: string, id: string, name: string, readingOnly: boolean, print: string) =>
    pede<Connection>('PUT', w(ws, `/connections/${id}/tools/${encodeURIComponent(name)}/read`), {
      soLeitura: readingOnly,
      impressao: print,
    }),
  reconectaConexao: (
    ws: string,
    id: string,
    d: Pick<NewConnection, 'token' | 'email' | 'clienteId' | 'clienteSegredo' | 'cabecalhos'>,
  ) => pede<Call>('POST', w(ws, `/connections/${id}/reconnect`), d),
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
  lote: (ws: string, items: BatchChange[]) =>
    pede<{ feitos: Agent[]; recusados: { id: string; nome: string; motivo: string }[] }>(
      'POST',
      w(ws, '/agents/batch'),
      { itens: items },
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
  mapa: (ws: string) => pede<TeamMap>('GET', w(ws, '/team/map')),
  moveNoMapa: (ws: string, d: { agenteId: string; de: string | null; para: string | null }) =>
    pede('POST', w(ws, '/team/map/move'), d),
  usoEquipe: (ws: string, days = 0) =>
    pede<TeamUsage>('GET', w(ws, `/team/usage${days ? `?dias=${days}` : ''}`)),
}
