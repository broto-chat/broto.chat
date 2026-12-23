import type { Agente } from './agente'
import type { PoliticaAutonomia } from './autonomia'
import type { Execucao } from './execucao'
import type { Id } from './id'
import { comTextos } from './textosLazy'
import type { Escopo } from './visibilidade'
import type { Cargo } from './workspace'

export type Permissao =
  | 'conversas.enviar'
  | 'canais.criar'
  | 'canais.gerenciar'
  | 'agentes.conversar'
  | 'agentes.criar'
  | 'agentes.editar'
  | 'agentes.aprovar'
  | 'autonomia.gerenciar'
  | 'rotinas.criar'
  | 'equipe.organizar'
  | 'equipe.ver_tudo'
  | 'apps.conectar'
  | 'maquinas.gerenciar'
  | 'cofre.gerenciar'
  | 'chaves.ia'
  | 'wiki.editar'
  | 'memoria.revisar'
  | 'pessoas.convidar'
  | 'pessoas.gerenciar'
  | 'cargos.gerenciar'
  | 'custos.ver'
  | 'auditoria.ver'
  | 'workspace.ajustes'

export interface InfoPermissao {
  id: Permissao
  titulo: string
  descricao: string
}

const permissao = (id: Permissao): InfoPermissao =>
  comTextos({ id }, { titulo: `team.perm.${id}.title`, descricao: `team.perm.${id}.desc` })

const grupo = (chave: string, ids: Permissao[]): { titulo: string; itens: InfoPermissao[] } =>
  comTextos({ itens: ids.map(permissao) }, { titulo: `team.perm.group.${chave}` })

export const GRUPOS_PERMISSOES: { titulo: string; itens: InfoPermissao[] }[] = [
  grupo('conversations', ['conversas.enviar', 'canais.criar', 'canais.gerenciar']),
  grupo('agents', [
    'agentes.conversar',
    'agentes.criar',
    'autonomia.gerenciar',
    'agentes.editar',
    'agentes.aprovar',
    'rotinas.criar',
    'equipe.organizar',
    'equipe.ver_tudo',
  ]),
  grupo('appsMachines', ['apps.conectar', 'maquinas.gerenciar', 'cofre.gerenciar', 'chaves.ia']),
  grupo('wikiMemory', ['wiki.editar', 'memoria.revisar']),
  grupo('workspace', [
    'pessoas.convidar',
    'pessoas.gerenciar',
    'cargos.gerenciar',
    'custos.ver',
    'auditoria.ver',
    'workspace.ajustes',
  ]),
]

export const PERMISSOES: InfoPermissao[] = GRUPOS_PERMISSOES.flatMap((g) => g.itens)
export const TODAS_PERMISSOES = PERMISSOES.map((p) => p.id)

export const PERMISSOES_TODOS_PADRAO: Permissao[] = [
  'conversas.enviar',
  'canais.criar',
  'agentes.conversar',
  'agentes.criar',
  'rotinas.criar',
  'wiki.editar',
  'memoria.revisar',
]

export interface CargoTime {
  id: Id
  workspaceId: Id
  nome: string
  cor: string
  descricao: string
  permissoes: Permissao[]
  criadoEm: number
}

export interface MembroEquipe {
  id: Id
  nome: string
  email: string
  cargo: Cargo
  cargos: Id[]
  setores: Id[]
  escopo: Escopo | null
}

export interface ContextoPermissao {
  cargo: Cargo
  cargos: Id[]
  todos: Permissao[]
  cargosTime: CargoTime[]
}

export function permissoesDe(c: ContextoPermissao): Set<Permissao> {
  if (c.cargo === 'owner' || c.cargo === 'admin') return new Set(TODAS_PERMISSOES)
  const s = new Set<Permissao>(c.todos)
  for (const id of c.cargos) for (const p of c.cargosTime.find((x) => x.id === id)?.permissoes ?? []) s.add(p)
  return s
}

export type AcaoCanal = 'enviar' | 'chamar' | 'gerenciar'
export type ValorExcecao = 'permitir' | 'negar'

export interface ExcecaoCanal {
  alvo: string
  enviar?: ValorExcecao
  chamar?: ValorExcecao
  gerenciar?: ValorExcecao
}

export const ACOES_CANAL: { id: AcaoCanal; titulo: string; descricao: string; padrao: Permissao }[] = [
  comTextos(
    { id: 'enviar' as const, padrao: 'conversas.enviar' as const },
    { titulo: 'team.channel.enviar.title', descricao: 'team.channel.enviar.desc' },
  ),
  comTextos(
    { id: 'chamar' as const, padrao: 'agentes.conversar' as const },
    { titulo: 'team.channel.chamar.title', descricao: 'team.channel.chamar.desc' },
  ),
  comTextos(
    { id: 'gerenciar' as const, padrao: 'canais.gerenciar' as const },
    { titulo: 'team.channel.gerenciar.title', descricao: 'team.channel.gerenciar.desc' },
  ),
]

export function podeNoCanal(
  acao: AcaoCanal,
  pessoaId: Id,
  c: ContextoPermissao,
  excecoes: ExcecaoCanal[],
): { pode: boolean; por: 'dono' | 'pessoa' | 'cargo' | 'todos' | 'padrao' } {
  if (c.cargo === 'owner') return { pode: true, por: 'dono' }
  const da = (alvo: string) => excecoes.find((e) => e.alvo === alvo)?.[acao]
  const pessoa = da(`pessoa:${pessoaId}`)
  if (pessoa) return { pode: pessoa === 'permitir', por: 'pessoa' }
  const dosCargos = [`cargo:${c.cargo}`, ...c.cargos.map((id) => `cargo:${id}`)].map(da).filter(Boolean)
  if (dosCargos.length) return { pode: dosCargos.includes('permitir'), por: 'cargo' }
  const todos = da('todos')
  if (todos) return { pode: todos === 'permitir', por: 'todos' }
  const padrao = ACOES_CANAL.find((a) => a.id === acao)?.padrao as Permissao
  return { pode: permissoesDe(c).has(padrao), por: 'padrao' }
}

export interface Setor {
  id: Id
  workspaceId: Id
  nome: string
  cor: string
  responsavelId: Id | null
  substitutoId: Id | null
  supervisorId: Id | null
  autonomia: PoliticaAutonomia
  ordem: number
  criadoEm: number
}

export function quemCuida(a: Pick<Agente, 'responsavelId' | 'setorId'>, setores: Setor[]): Id | null {
  if (a.responsavelId) return a.responsavelId
  return setores.find((s) => s.id === a.setorId)?.responsavelId ?? null
}

export function podeAprovar(
  pessoaId: Id,
  a: Pick<Agente, 'responsavelId' | 'setorId'>,
  setores: Setor[],
  perms: Set<Permissao>,
): boolean {
  if (perms.has('agentes.aprovar')) return true
  if (a.responsavelId === pessoaId) return true
  const s = setores.find((x) => x.id === a.setorId)
  return !!s && (s.responsavelId === pessoaId || s.substitutoId === pessoaId)
}

export function destinoDoPedido(a: Pick<Agente, 'responsavelId' | 'setorId'>, setores: Setor[]): Id[] | null {
  const s = setores.find((x) => x.id === a.setorId)
  const ids = [a.responsavelId, s?.responsavelId, s?.substitutoId].filter((x): x is Id => !!x)
  return ids.length ? [...new Set(ids)] : null
}

export const gerenciaAgente = (pessoaId: Id, a: Pick<Agente, 'responsavelId'>, perms: Set<Permissao>) =>
  a.responsavelId === pessoaId || perms.has('agentes.editar') || perms.has('equipe.organizar')

export function criaCiclo(agenteId: Id, respondeA: Id | null, agentes: Pick<Agente, 'id' | 'respondeA'>[]) {
  let atual = respondeA
  const vistos = new Set<Id>()
  while (atual) {
    if (atual === agenteId) return true
    if (vistos.has(atual)) return false
    vistos.add(atual)
    atual = agentes.find((x) => x.id === atual)?.respondeA ?? null
  }
  return false
}

export interface QuemFala {
  todos: boolean
  cargos: string[]
  pessoas: Id[]
}

export const QUEM_FALA_PADRAO: QuemFala = { todos: true, cargos: [], pessoas: [] }

export function podeFalar(
  pessoaId: Id,
  a: Pick<Agente, 'responsavelId' | 'quemFala'>,
  c: ContextoPermissao,
): boolean {
  if (c.cargo === 'owner' || c.cargo === 'admin') return true
  if (!permissoesDe(c).has('agentes.conversar')) return false
  if (a.responsavelId === pessoaId) return true
  const q = a.quemFala ?? QUEM_FALA_PADRAO
  if (q.todos) return true
  if (q.pessoas.includes(pessoaId)) return true
  return [c.cargo, ...c.cargos].some((x) => q.cargos.includes(x))
}

export interface LimitesPessoa {
  padrao: number | null
  porCargo: Record<string, number | null>
  porPessoa: Record<Id, number | null>
  noLimite: 'parar' | 'avisar'
  aviso80: boolean
}

export const LIMITES_PADRAO: LimitesPessoa = {
  padrao: null,
  porCargo: {},
  porPessoa: {},
  noLimite: 'parar',
  aviso80: true,
}

export function limiteDe(
  m: Pick<MembroEquipe, 'id' | 'cargo' | 'cargos'>,
  l: LimitesPessoa,
): { valor: number | null; origem: 'pessoa' | 'cargo' | 'padrao' | 'dono' } {
  if (m.cargo === 'owner') return { valor: null, origem: 'dono' }
  if (m.id in l.porPessoa) return { valor: l.porPessoa[m.id] ?? null, origem: 'pessoa' }
  const chaves = [m.cargo, ...m.cargos].filter((k) => k in l.porCargo)
  if (chaves.length) {
    const vals = chaves.map((k) => l.porCargo[k] ?? null)
    return { valor: vals.includes(null) ? null : Math.max(...(vals as number[])), origem: 'cargo' }
  }
  return { valor: l.padrao, origem: 'padrao' }
}

export interface UsoPessoa {
  pessoaId: Id
  pedidos: number
  gasto: number
  agentes: { agenteId: Id; pedidos: number }[]
}

export function somaUsoPorPessoa(
  execs: Pick<Execucao, 'agenteId' | 'pessoaId' | 'tokensEntrada' | 'tokensSaida'>[],
  preco: (agenteId: Id, entrada: number, saida: number) => number,
  dono: (agenteId: Id) => Id | null,
): UsoPessoa[] {
  const por = new Map<Id, UsoPessoa & { conta: Map<Id, number> }>()
  for (const e of execs) {
    const p = e.pessoaId ?? dono(e.agenteId)
    if (!p) continue
    let u = por.get(p)
    if (!u) {
      u = { pessoaId: p, pedidos: 0, gasto: 0, agentes: [], conta: new Map() }
      por.set(p, u)
    }
    u.pedidos++
    u.gasto += preco(e.agenteId, e.tokensEntrada, e.tokensSaida)
    u.conta.set(e.agenteId, (u.conta.get(e.agenteId) ?? 0) + 1)
  }
  return [...por.values()].map(({ conta, ...u }) => ({
    ...u,
    agentes: [...conta.entries()]
      .map(([agenteId, pedidos]) => ({ agenteId, pedidos }))
      .sort((a, b) => b.pedidos - a.pedidos),
  }))
}

export function inicioDoMes(t = Date.now()) {
  const d = new Date(t)
  d.setDate(1)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}
