import type {
  Agente,
  AppCatalogo,
  CargoTime,
  Conexao,
  Entrega,
  EstadoTela,
  Evento,
  Habilidade,
  ItemCofre,
  Maquina,
  Memoria,
  Mudanca,
  MudancaDaNota,
  OrdemRegistrada,
  PaginaWiki,
  PainelOperacao,
  PreviaSkillsDoGithub,
  Proposta,
  RegrasCerebro,
  RespostaLaco,
  RespostaSaude,
  ResumoDeUsos,
  Setor,
  UsoDeConexao,
} from '@broto/tipos'
import type { UsoDoPlano } from '../../funcoes/ajustes/ia/planoDeUso'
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
    pede<Evento[]>(
      'GET',
      w(
        ws,
        `/audit?${Object.entries(f)
          .filter(([, v]) => v !== undefined && v !== '')
          .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
          .join('&')}`,
      ),
    ),
  usoPlano: (ws: string) => pede<UsoDoPlano>('GET', w(ws, '/uso/plano')),
  usoDiario: (ws: string, dias = 30) => pede<UsoDia[]>('GET', w(ws, `/usage/daily?dias=${dias}`)),

  mudancas: (ws: string, alvo?: string) =>
    pede<Mudanca[]>('GET', w(ws, `/changes${alvo ? `?alvo=${encodeURIComponent(alvo)}` : ''}`)),
  desfazMudanca: (ws: string, id: string) => pede<Mudanca>('POST', w(ws, `/changes/${id}/undo`)),
  propostas: (ws: string) => pede<Proposta[]>('GET', w(ws, '/proposals')),
  aplicaProposta: (ws: string, id: string) => pede<Proposta>('POST', w(ws, `/proposals/${id}/apply`)),
  recusaProposta: (ws: string, id: string) => pede<Proposta>('POST', w(ws, `/proposals/${id}/reject`)),
  organizaMemoria: (ws: string, agenteId: string) =>
    pede<{ antes: number; depois: number; juntadas: number; removidas: number }>(
      'POST',
      w(ws, `/agents/${agenteId}/memory/organize`),
    ),
  detalheExecucao: (ws: string, id: string) =>
    pede<import('../respostas').DetalheDaExecucao>('GET', w(ws, `/runs/${id}/detail`)),
  memorias: (ws: string, agenteId: string) => pede<Memoria[]>('GET', w(ws, `/agents/${agenteId}/memories`)),
  criaMemoria: (ws: string, agenteId: string, texto: string) =>
    pede<Memoria>('POST', w(ws, `/agents/${agenteId}/memories`), { texto }),
  mudaMemoria: (ws: string, id: string, d: Partial<Pick<Memoria, 'texto' | 'estado'>>) =>
    pede<Memoria>('PATCH', w(ws, `/memories/${id}`), d),
  apagaMemoria: (ws: string, id: string) => pede('DELETE', w(ws, `/memories/${id}`)),

  habilidades: (ws: string) => pede<Habilidade[]>('GET', w(ws, '/skills')),
  criaHabilidade: (
    ws: string,
    d: Partial<DadosHabilidade> & Pick<DadosHabilidade, 'nome' | 'titulo' | 'instrucao'>,
  ) => pede<Habilidade>('POST', w(ws, '/skills'), d),
  mudaHabilidade: (ws: string, id: string, d: Partial<DadosHabilidade>) =>
    pede<Habilidade>('PATCH', w(ws, `/skills/${id}`), d),
  apagaHabilidade: (ws: string, id: string) => pede('DELETE', w(ws, `/skills/${id}`)),
  importaSkill: (ws: string, texto: string) => pede<Habilidade>('POST', w(ws, '/skills/import'), { texto }),
  previaSkillsGithub: (ws: string, url: string) =>
    pede<PreviaSkillsDoGithub>('POST', w(ws, '/skills/github/preview'), { url }),
  importaSkillsGithub: (ws: string, url: string, caminhos: string[]) =>
    pede<{ criadas: Habilidade[]; puladas: { nome: string; motivo: string }[] }>(
      'POST',
      w(ws, '/skills/github/import'),
      { url, caminhos },
    ),
  maquinas: (ws: string) => pede<Maquina[]>('GET', w(ws, '/machines')),
  nuvens: (ws: string) => pede<Nuvens>('GET', w(ws, '/clouds')),
  precosNuvem: (ws: string, provedor: string) =>
    pede<Record<string, number>>('GET', w(ws, `/clouds/${provedor}/prices`)),
  criaMaquina: (
    ws: string,
    d: {
      nome: string
      tipo: Maquina['tipo']
      provedor?: string
      regiao?: string
      tamanho?: string
    },
  ) => pede<{ maquina: Maquina; token?: string; comando?: string }>('POST', w(ws, '/machines'), d),
  novoTokenMaquina: (ws: string, id: string) =>
    pede<{ token: string; comando: string }>('POST', w(ws, `/machines/${id}/token`)),
  mudaMaquina: (ws: string, id: string, d: { nome: string }) =>
    pede<Maquina>('PATCH', w(ws, `/machines/${id}`), d),
  apagaMaquina: (ws: string, id: string) => pede('DELETE', w(ws, `/machines/${id}`)),
  saudeMaquina: (ws: string, id: string) => pede<RespostaSaude>('GET', w(ws, `/machines/${id}/health`)),
  reiniciaMaquina: (ws: string, id: string) => pede('POST', w(ws, `/machines/${id}/restart`)),
  registroMaquina: (ws: string, id: string) =>
    pede<{ eventos: Evento[]; ordens: OrdemRegistrada[] }>('GET', w(ws, `/machines/${id}/log`)),
  estadoTela: (ws: string, maquina: string, agente: string) =>
    pede<EstadoTela>('GET', w(ws, `/machines/${maquina}/screen/${agente}`)),
  usoTela: (ws: string, maquina: string, agente: string) =>
    pede<UsoTela>('GET', w(ws, `/machines/${maquina}/screen/${agente}/usage`)),
  urlFotoTela: (ws: string, maquina: string, agente: string) =>
    `/api/w/${ws}/machines/${maquina}/screen/${agente}/photo?t=${Date.now()}`,
  urlMiniaturaTela: (ws: string, maquina: string, agente: string, largura = 480) =>
    `/api/w/${ws}/machines/${maquina}/screen/${agente}/thumbnail?largura=${largura}&t=${Date.now()}`,
  urlTelaAoVivo: (ws: string, maquina: string, agente: string, assumir: boolean) =>
    `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/w/${ws}/machines/${maquina}/screen/${agente}?modo=${assumir ? 'assumir' : 'assistir'}`,
  cofre: (ws: string) => pede<ItemCofre[]>('GET', w(ws, '/vault')),
  criaItemCofre: (
    ws: string,
    d: Pick<ItemCofre, 'tipo' | 'nome' | 'site' | 'usuario' | 'descricao' | 'agentes'> &
      Partial<Pick<ItemCofre, 'expiraEm'>> & { valor: string },
  ) => pede<ItemCofre>('POST', w(ws, '/vault'), d),
  mudaItemCofre: (
    ws: string,
    id: string,
    d: Partial<
      Pick<ItemCofre, 'nome' | 'site' | 'usuario' | 'descricao' | 'agentes' | 'expiraEm'> & { valor: string }
    >,
  ) => pede<ItemCofre>('PATCH', w(ws, `/vault/${id}`), d),
  historicoCofre: (ws: string, id: string) => pede<Evento[]>('GET', w(ws, `/vault/${id}/history`)),
  apagaItemCofre: (ws: string, id: string) => pede('DELETE', w(ws, `/vault/${id}`)),
  caixa: (ws: string) => pede<Caixa>('GET', w(ws, '/inbox')),
  operacao: (ws: string) => pede<PainelOperacao>('GET', w(ws, '/operation')),
  lacoDoProjeto: (ws: string, repo: string) =>
    pede<RespostaLaco>('GET', w(ws, `/operation/loop?repo=${encodeURIComponent(repo)}`)),
  caixaVista: (ws: string) => pede<Caixa>('POST', w(ws, '/inbox/viewed')),
  caixaArquiva: (ws: string, chaves: string[]) => pede<Caixa>('POST', w(ws, '/inbox/archive'), { chaves }),
  resumo: (ws: string, dispositivo: string) =>
    pede<ResumoDeVolta>('GET', w(ws, `/summary?dispositivo=${encodeURIComponent(dispositivo)}`)),
  resumoVisita: (ws: string, dispositivo: string) => pede('POST', w(ws, '/summary/visit'), { dispositivo }),
  resumoDispensa: (ws: string, dispositivo: string) =>
    pede('POST', w(ws, '/summary/dismiss'), { dispositivo }),
  wiki: (ws: string) => pede<PaginaWiki[]>('GET', w(ws, '/wiki')),
  criaPagina: (
    ws: string,
    d: { titulo: string; corpo: string } & Partial<Pick<PaginaWiki, 'tipo' | 'resumo' | 'tags' | 'setorId'>>,
  ) => pede<PaginaWiki>('POST', w(ws, '/wiki'), d),
  mudaPagina: (ws: string, id: string, d: MudancaDaNota) =>
    pede<PaginaWiki>('PATCH', w(ws, `/wiki/${id}`), d),
  buscaCerebro: (ws: string, q: string, tipo?: string) =>
    pede<{ id: string; trecho: string }[]>(
      'GET',
      w(ws, `/brain/search?q=${encodeURIComponent(q)}${tipo ? `&tipo=${encodeURIComponent(tipo)}` : ''}`),
    ),
  revisaNota: (ws: string, id: string, acao: 'aceitar' | 'descartar') =>
    pede<PaginaWiki | { ok: true }>('POST', w(ws, `/wiki/${id}/review`), { acao }),
  confirmaNota: (ws: string, id: string) => pede<PaginaWiki>('POST', w(ws, `/wiki/${id}/confirm`)),
  exportaCerebro: (ws: string) =>
    pede<{ regras: RegrasCerebro; arquivos: { caminho: string; conteudo: string }[] }>(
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
    pede<Entrega>('POST', w(ws, `/deliveries/${id}/pin`), { fixada }),
  conexoes: (ws: string) => pede<Conexao[]>('GET', w(ws, '/connections')),
  catalogoApps: (ws: string) => pede<{ stdio: boolean; apps: AppCatalogo[] }>('GET', w(ws, '/app-catalog')),
  criaConexao: (ws: string, d: NovaConexao) => pede<Ligacao>('POST', w(ws, '/connections'), d),
  mudaConexao: (
    ws: string,
    id: string,
    d: Partial<Pick<NovaConexao, 'nome' | 'url' | 'args' | 'token' | 'clienteId' | 'clienteSegredo'>> & {
      ligada?: boolean
    },
  ) => pede<Conexao>('PATCH', w(ws, `/connections/${id}`), d),
  testaConexao: (ws: string, id: string) => pede<Ligacao>('POST', w(ws, `/connections/${id}/test`)),
  usosDasConexoes: (ws: string) => pede<Record<string, ResumoDeUsos>>('GET', w(ws, '/connections/usages')),
  usosDaConexao: (ws: string, id: string) => pede<UsoDeConexao[]>('GET', w(ws, `/connections/${id}/usages`)),
  marcaLeitura: (ws: string, id: string, nome: string, soLeitura: boolean, impressao: string) =>
    pede<Conexao>('PUT', w(ws, `/connections/${id}/tools/${encodeURIComponent(nome)}/read`), {
      soLeitura,
      impressao,
    }),
  reconectaConexao: (
    ws: string,
    id: string,
    d: Pick<NovaConexao, 'token' | 'email' | 'clienteId' | 'clienteSegredo' | 'cabecalhos'>,
  ) => pede<Ligacao>('POST', w(ws, `/connections/${id}/reconnect`), d),
  apagaConexao: (ws: string, id: string) => pede('DELETE', w(ws, `/connections/${id}`)),

  criaSetor: (
    ws: string,
    d: Pick<Setor, 'nome'> & Partial<Pick<Setor, 'cor' | 'responsavelId'>> & { agentes?: string[] },
  ) => pede<Setor>('POST', w(ws, '/departments'), d),
  mudaSetor: (
    ws: string,
    id: string,
    d: Partial<Pick<Setor, 'nome' | 'cor' | 'responsavelId' | 'substitutoId' | 'supervisorId' | 'autonomia'>>,
  ) => pede<Setor>('PATCH', w(ws, `/departments/${id}`), d),
  ordenaSetores: (ws: string, ids: string[]) => pede<Setor[]>('POST', w(ws, '/departments/order'), { ids }),
  apagaSetor: (ws: string, id: string) => pede('DELETE', w(ws, `/departments/${id}`)),
  lote: (ws: string, itens: MudancaLote[]) =>
    pede<{ feitos: Agente[]; recusados: { id: string; nome: string; motivo: string }[] }>(
      'POST',
      w(ws, '/agents/batch'),
      { itens },
    ),
  criaCargoTime: (
    ws: string,
    d: Pick<CargoTime, 'nome'> & Partial<Pick<CargoTime, 'cor' | 'descricao' | 'permissoes'>>,
  ) => pede<CargoTime>('POST', w(ws, '/roles'), d),
  mudaCargoTime: (
    ws: string,
    id: string,
    d: Partial<Pick<CargoTime, 'nome' | 'cor' | 'descricao' | 'permissoes'>>,
  ) => pede<CargoTime>('PATCH', w(ws, `/roles/${id}`), d),
  apagaCargoTime: (ws: string, id: string) => pede('DELETE', w(ws, `/roles/${id}`)),
  mapa: (ws: string) => pede<MapaEquipe>('GET', w(ws, '/team/map')),
  moveNoMapa: (ws: string, d: { agenteId: string; de: string | null; para: string | null }) =>
    pede('POST', w(ws, '/team/map/move'), d),
  usoEquipe: (ws: string, dias = 0) =>
    pede<UsoEquipe>('GET', w(ws, `/team/usage${dias ? `?dias=${dias}` : ''}`)),
}
