import type {
  Agente,
  Aprovacao,
  CabecalhoConexao,
  Cargo,
  CargoTime,
  Conexao,
  Conversa,
  Entrega,
  Escopo,
  Execucao,
  GRUPOS_FERRAMENTAS,
  Habilidade,
  ItemCaixa,
  ItemDeFora,
  ItemDoPlano,
  Maquina,
  Mensagem,
  MensagemAgendada,
  PacoteDeTime,
  Permissao,
  Pessoa,
  PROVEDORES,
  Proposta,
  Provedor,
  Rotina,
  Setor,
  Workspace,
} from '@broto/tipos'
import { traduz } from '@broto/tipos'
import { apiAdministracao } from './pedidos/administracao'
import { apiConta } from './pedidos/conta'
import { apiConversas } from './pedidos/conversas'
import { apiTrabalho } from './pedidos/trabalho'

export class ErroApi extends Error {
  constructor(
    readonly status: number,
    msg: string,
    readonly dados?: Record<string, unknown>,
    readonly espera?: number,
  ) {
    super(msg)
  }
}

export interface SenhaTrocada {
  ok: true
  tokensApagados?: number
  tokensMantidos?: number
}

export function erroDaDecisao(
  e: unknown,
  recarregar: () => unknown,
  padrao = traduz('client.decisionFailed'),
) {
  if (e instanceof ErroApi && e.status === 409) {
    recarregar()
    return e.message
  }
  return padrao
}

export type EstadoGithubApp = {
  estado: 'nao_criado' | 'criado' | 'instalado' | 'erro'
  podeConectar: boolean
  motivo: string | null
  app: { id: number; slug: string } | null
  instalacao: { id: number; conta: string } | null
  erro: string | null
}

export const EVENTO_DISCO_CHEIO = 'broto:disco-cheio'

export type EstadoDisco = { travado: boolean; livre: number | null; destravaCom?: number }

export function avisaDiscoCheio(disco: unknown) {
  const d = (disco ?? {}) as Partial<EstadoDisco>
  window.dispatchEvent(
    new CustomEvent<EstadoDisco>(EVENTO_DISCO_CHEIO, {
      detail: {
        travado: true,
        livre: typeof d.livre === 'number' ? d.livre : null,
        ...(d.destravaCom ? { destravaCom: d.destravaCom } : {}),
      },
    }),
  )
}

export async function pede<T>(metodo: string, caminho: string, corpo?: unknown): Promise<T> {
  const r = await fetch(`/api${caminho}`, {
    method: metodo,
    headers: corpo === undefined ? {} : { 'content-type': 'application/json' },
    ...(corpo === undefined ? {} : { body: JSON.stringify(corpo) }),
    credentials: 'same-origin',
  })
  const dados = r.headers.get('content-type')?.includes('json') ? await r.json() : await r.text()
  if (!r.ok) {
    if (r.status === 507) avisaDiscoCheio((dados as { disco?: unknown })?.disco)
    const espera = Number(r.headers.get('retry-after'))
    throw new ErroApi(
      r.status,
      (dados as { erro?: string })?.erro ?? traduz('client.requestFailed'),
      typeof dados === 'object' && dados ? (dados as Record<string, unknown>) : undefined,
      Number.isFinite(espera) && espera > 0 ? espera : undefined,
    )
  }
  return dados as T
}

export type WsComCargo = Workspace & { cargo: Cargo }
export interface Conta {
  pessoa: Pessoa | null
  workspaces?: WsComCargo[]
  primeiroAcesso?: boolean
  semHttps?: boolean
}
export interface Membro {
  id: string
  nome: string
  email: string
  cargo: Cargo
  cargos: string[]
  setores: string[]
  escopo: Escopo | null
}
export interface MeuUso {
  gasto: number
  pedidos: number
  limite: number | null
  origem: 'pessoa' | 'cargo' | 'padrao' | 'dono'
  noLimite: 'parar' | 'avisar'
}
export interface UsoDaPessoa {
  pessoaId: string
  pedidos: number
  gasto: number
  gastoMes: number
  agentes: { agenteId: string; pedidos: number }[]
  limite: number | null
  origem: MeuUso['origem']
  cuidaDe: string[]
  criou: number
}
export interface UsoEquipe {
  desde: number
  todos: boolean
  pessoas: UsoDaPessoa[]
  agora: {
    id: string
    agenteId: string
    pessoaId: string | null
    titulo: string
    estado: Execucao['estado']
    conversaId: string | null
    desde: number
  }[]
}
export interface MapaEquipe {
  canais: { id: string; nome: string; agentes: string[] }[]
  ajudas: { de: string; para: string; vezes: number }[]
}
export type MudancaLote = { id: string } & Partial<
  Pick<Agente, 'setorId' | 'responsavelId' | 'respondeA' | 'provedor' | 'modelo' | 'pausado'>
>
export interface Caixa {
  itens: ItemCaixa[]
  vistaEm: number
}
export interface ItemResumo {
  chave: string
  tipo: ItemCaixa['tipo']
  titulo: string
  autor: string
  em: number
}
export interface ResumoDeVolta {
  mostrar: boolean
  fora: number
  grupos: { esperando: ItemResumo[]; falhou: ItemResumo[]; feito: ItemResumo[] }
  total: number
}
export interface Painel {
  workspace: Workspace
  cargo: Cargo
  membros: Membro[]
  permissoes: Permissao[]
  escopo: Escopo
  setores: Setor[]
  cargosTime: CargoTime[]
  meuUso: MeuUso
  agentes: Agente[]
  conversas: Conversa[]
  aprovacoes: Aprovacao[]
  propostas: Proposta[]
  habilidades: Habilidade[]
  conexoes: Conexao[]
  integracoes?: { id: string; nome: string }[]
  maquinas: Maquina[]
  provedores: typeof PROVEDORES
  grupos: typeof GRUPOS_FERRAMENTAS
}
export type Agendada = MensagemAgendada & { onde: string }
export type RotinaD = Rotina & { descricao: string; aviso?: string }
export interface PreviaTime {
  de: 'broto' | 'bundle'
  origem: { app: string; ref: string; nome: string }
  pacote: PacoteDeTime
  itens: ItemDoPlano[]
  deFora: ItemDeFora[]
  cerebro: { provedor: Provedor; modelo: string }
}
export interface Inicio {
  aprovacoes: Aprovacao[]
  ativas: Execucao[]
  entregas: Entrega[]
  rotinas: RotinaD[]
}
export interface Provedores {
  segredos: { nome: string; guardado: boolean; noAmbiente: boolean }[]
  ollama: { url: string; ligado: boolean; modelos: string[] }
  claudeCode: { instalado: boolean }
}
export interface NovaConexao {
  app: string
  nome?: string
  transporte?: Conexao['transporte']
  url?: string
  args?: string[]
  autenticacao?: Conexao['autenticacao'] | 'automatico'
  cabecalhos?: CabecalhoConexao[]
  token?: string
  modoToken?: string
  email?: string
  clienteId?: string
  clienteSegredo?: string
  agentes?: string[]
}
export interface OcupacaoServidor {
  partes: { id: string; nome: string; bytes: number }[]
  copiasAntigas: number
  completo: boolean
  disco: { livre: number; total: number } | null
}
export interface Ligacao {
  conexao: Conexao
  entrar: string | null
}
export interface UsoDia {
  dia: string
  agenteId: string
  execucoes: number
  entrada: number
  saida: number
}
export type DadosHabilidade = Pick<Habilidade, 'nome' | 'titulo' | 'descricao' | 'instrucao' | 'agenteId'>
export interface Arquivo {
  nome: string
  pasta: boolean
  tamanho: number
}

export const w = (ws: string, resto = '') => `/w/${ws}${resto}`

export interface Nuvens {
  publico: boolean
  provedores: {
    id: string
    nome: string
    chave: string
    regioes: { id: string; nome: string }[]
    tamanhos: { id: string; nome: string }[]
    temChave: boolean
  }[]
}

export interface AchadoMensagem {
  id: string
  conversaId: string
  threadId: string | null
  autorTipo: Mensagem['autorTipo']
  autorId: string | null
  criadoEm: number
  trecho: string
}

export interface PreviaLink {
  url: string
  site: string
  titulo: string
  descricao?: string
}

export const api = {
  ...apiConta,
  ...apiConversas,
  ...apiTrabalho,
  ...apiAdministracao,
}

export type UsoDeTela = {
  conversaId: string | null
  conversaTitulo?: string
  agenteId: string
  em: number
  acoes: number
}
export type UsoTela = {
  agora: number
  janelaMs: number
  atual: UsoDeTela | null
  ultimo: UsoDeTela | null
  recentes: UsoDeTela[]
}
