import type { Agente } from './agente'
import { CORES_BROTO } from './aparencia'
import type { ModoAutonomia, PoliticaAutonomia } from './autonomia'
import { type Permissao, TODAS_PERMISSOES } from './equipe'
import { traduz } from './i18n'
import type { Id } from './id'
import type { Provedor } from './provedores'
import { registroTraduzido } from './registroTraduzido'
import { cargoEmIngles } from './valoresRenomeados'
import type { Escopo } from './visibilidade'

export type AlvoMudanca =
  | 'agente'
  | 'workspace'
  | 'rotina'
  | 'pessoa'
  | 'convite'
  | 'cargo'
  | 'setor'
  | 'cofre'
  | 'conexao'
  | 'maquina'
  | 'canal'

export const NOME_ALVO: Record<AlvoMudanca, string> = registroTraduzido({
  agente: 'mgmt.target.agent',
  workspace: 'mgmt.target.workspace',
  rotina: 'mgmt.target.routine',
  pessoa: '',
  convite: 'mgmt.target.invite',
  cargo: 'mgmt.target.role',
  setor: 'mgmt.target.department',
  cofre: 'mgmt.target.vault',
  conexao: 'mgmt.target.connection',
  maquina: 'mgmt.target.machine',
  canal: 'mgmt.target.channel',
})

export interface Mudanca {
  id: Id
  workspaceId: Id
  alvoTipo: AlvoMudanca
  alvoId: Id
  alvoNome: string
  acao: 'criar' | 'alterar' | 'apagar' | 'desfazer'
  antes: Record<string, unknown> | null
  depois: Record<string, unknown>
  autorTipo: 'person' | 'agent'
  autorId: Id | null
  emNomeDe: Id | null
  execucaoId: Id | null
  propostaId: Id | null
  motivo: string
  desfeitaEm: number | null
  desfeitaPor: Id | null
  criadoEm: number
}

export const CAMPOS_AGENTE = [
  'nome',
  'funcao',
  'instrucoes',
  'cor',
  'provedor',
  'modelo',
  'esforco',
  'setorId',
  'responsavelId',
  'acessos',
  'autonomia',
  'pausado',
  'limiteMensal',
  'maquinaId',
] as const satisfies readonly (keyof Agente)[]
export type CampoAgente = (typeof CAMPOS_AGENTE)[number]

export const CAMPOS_AJUSTES = ['autonomia', 'linguagem', 'tetoMensal', 'visibilidade', 'fuso'] as const
export type CampoAjuste = (typeof CAMPOS_AJUSTES)[number]

export type DadosAgente = Partial<Omit<Pick<Agente, CampoAgente>, 'autonomia'>> & {
  autonomia?: Partial<PoliticaAutonomia>
}

export type ItemGestao =
  | { tipo: 'criar_agente'; dados: DadosAgente & { nome: string; setorNome?: string } }
  | { tipo: 'alterar_agente'; agenteId: Id; dados: DadosAgente }
  | { tipo: 'alterar_ajustes'; dados: Record<string, unknown> }
  | {
      tipo: 'criar_rotina'
      agenteId: Id
      dados: { nome: string; quando: string; instrucao: string; conversaId?: Id | null }
    }
  | { tipo: 'convidar_pessoa'; dados: { email: string; cargo: CargoBase } }
  | { tipo: 'alterar_pessoa'; pessoaId: Id; alvo: string; dados: DadosPessoa }
  | { tipo: 'remover_pessoa'; pessoaId: Id; alvo: string }
  | { tipo: 'criar_cargo'; dados: DadosCargo & { nome: string } }
  | { tipo: 'alterar_cargo'; cargoId: Id; alvo: string; dados: DadosCargo }
  | { tipo: 'apagar_cargo'; cargoId: Id; alvo: string }
  | { tipo: 'criar_setor'; dados: DadosSetor & { nome: string } }
  | { tipo: 'alterar_setor'; setorId: Id; alvo: string; dados: DadosSetor }
  | { tipo: 'apagar_setor'; setorId: Id; alvo: string }
  | { tipo: 'alterar_cofre'; itemId: Id; alvo: string; dados: DadosCofre }
  | { tipo: 'apagar_cofre'; itemId: Id; alvo: string }
  | { tipo: 'alterar_conexao'; conexaoId: Id; alvo: string; dados: { nome?: string; ligada?: boolean } }
  | { tipo: 'apagar_conexao'; conexaoId: Id; alvo: string }
  | { tipo: 'alterar_maquina'; maquinaId: Id; alvo: string; dados: { nome: string } }
  | { tipo: 'apagar_maquina'; maquinaId: Id; alvo: string }
  | { tipo: 'criar_canal'; dados: DadosCanal & { nome: string } }
  | { tipo: 'alterar_canal'; conversaId: Id; alvo: string; dados: DadosCanal }
  | { tipo: 'apagar_canal'; conversaId: Id; alvo: string }

export type CargoBase = 'admin' | 'member'
export interface DadosPessoa {
  cargo?: CargoBase
  cargos?: Id[]
  setores?: Id[]
  escopo?: Escopo | null
}
export interface DadosCargo {
  nome?: string
  cor?: string
  descricao?: string
  permissoes?: Permissao[]
}
export interface DadosSetor {
  nome?: string
  cor?: string
  responsavelId?: Id | null
  substitutoId?: Id | null
  autonomia?: Partial<PoliticaAutonomia>
}
export interface DadosCanal {
  nome?: string
  descricao?: string
  entram?: { tipo: 'person' | 'agent'; id: Id }[]
  saem?: { tipo: 'person' | 'agent'; id: Id }[]
}
export interface DadosCofre {
  nome?: string
  descricao?: string
  agentes?: Id[] | null
  expiraEm?: number | null
}

export const ITENS_SEM_VOLTA: ItemGestao['tipo'][] = [
  'apagar_cofre',
  'apagar_conexao',
  'apagar_maquina',
  'apagar_canal',
]

export type EstadoProposta = 'open' | 'applied' | 'declined' | 'failed'

export interface Proposta {
  id: Id
  workspaceId: Id
  agenteId: Id
  execucaoId: Id | null
  conversaId: Id | null
  titulo: string
  porque: string
  itens: ItemGestao[]
  estado: EstadoProposta
  decididaPor: Id | null
  decididaEm: number | null
  erro: string | null
  criadoEm: number
}

export function permissoesDoItem(item: ItemGestao): Permissao[] {
  const autonomia = (d: object) => ('autonomia' in d && d.autonomia ? (['autonomia.gerenciar'] as const) : [])
  const maquina = (d: object) => ('maquinaId' in d ? (['maquinas.gerenciar'] as const) : [])
  switch (item.tipo) {
    case 'criar_agente':
      return ['agentes.criar', ...autonomia(item.dados), ...maquina(item.dados)]
    case 'alterar_agente':
      return ['agentes.editar', ...autonomia(item.dados), ...maquina(item.dados)]
    case 'criar_rotina':
      return ['rotinas.criar']
    case 'alterar_ajustes':
      return ['workspace.ajustes', ...autonomia(item.dados)]
    case 'convidar_pessoa':
      return ['pessoas.convidar']
    case 'alterar_pessoa':
    case 'remover_pessoa':
      return ['pessoas.gerenciar']
    case 'criar_cargo':
    case 'alterar_cargo':
    case 'apagar_cargo':
      return ['cargos.gerenciar']
    case 'criar_setor':
    case 'apagar_setor':
      return ['equipe.organizar']
    case 'alterar_setor':
      return ['equipe.organizar', ...autonomia(item.dados)]
    case 'alterar_cofre':
    case 'apagar_cofre':
      return ['cofre.gerenciar']
    case 'alterar_conexao':
    case 'apagar_conexao':
      return ['apps.conectar']
    case 'alterar_maquina':
    case 'apagar_maquina':
      return ['maquinas.gerenciar']
    case 'criar_canal':
      return ['canais.criar']
    case 'alterar_canal':
    case 'apagar_canal':
      return ['canais.gerenciar']
  }
}

const PROVEDORES_VALIDOS: Provedor[] = ['demo', 'anthropic', 'openai', 'ollama', 'claude-code', 'codex']
const MODOS: ModoAutonomia[] = ['tudo', 'escrita', 'arriscado', 'automatico', 'autonomo']
const ACESSOS = ['nenhum', 'ler', 'escrever']

const texto = (v: unknown, max: number, campo: string) => {
  if (typeof v !== 'string') throw new Error(`${campo} must be text`)
  return v.trim().slice(0, max)
}

export function limpaDadosAgente(d: Record<string, unknown>): DadosAgente {
  const r: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(d)) {
    if (v === undefined) continue
    if (!(CAMPOS_AGENTE as readonly string[]).includes(k))
      throw new Error(`the field ${k} cannot be changed here`)
    if (k === 'nome') {
      const n = texto(v, 40, 'nome')
      if (!/^[\p{L}\d][\p{L}\d _-]*$/u.test(n)) throw new Error('nome: use letters, numbers, space, _ or -')
      const problema = problemaDoNome(n)
      if (problema)
        throw new Error(
          `the name "${n}" ${problema}. Use a short person-like name, such as ${NOMES_DE_AGENTE.slice(0, 4).join(', ')}; what the agent does goes in funcao`,
        )
      r.nome = n
    } else if (k === 'funcao') r.funcao = texto(v, 120, 'funcao')
    else if (k === 'instrucoes') r.instrucoes = texto(v, 40_000, 'instrucoes')
    else if (k === 'modelo') r.modelo = texto(v, 120, 'modelo')
    else if (k === 'cor') {
      if (!(CORES_BROTO as readonly string[]).includes(String(v)))
        throw new Error(`cor: one of ${CORES_BROTO.join(', ')}`)
      r.cor = v
    } else if (k === 'provedor') {
      if (!PROVEDORES_VALIDOS.includes(v as Provedor))
        throw new Error(`provedor: one of ${PROVEDORES_VALIDOS.join(', ')}`)
      r.provedor = v
    } else if (k === 'esforco') {
      if (!['baixo', 'medio', 'alto'].includes(String(v))) throw new Error('esforco: baixo, medio or alto')
      r.esforco = v
    } else if (k === 'setorId' || k === 'responsavelId')
      r[k] = v === null || v === '' ? null : texto(v, 60, k)
    else if (k === 'pausado') r.pausado = Boolean(v)
    else if (k === 'limiteMensal') {
      if (v !== null && (typeof v !== 'number' || v < 0))
        throw new Error('limiteMensal: a number in US$ or null')
      r.limiteMensal = v
    } else if (k === 'acessos') {
      if (!v || typeof v !== 'object') throw new Error('acessos: {grupo: nenhum|ler|escrever}')
      const a: Record<string, string> = {}
      for (const [g, n] of Object.entries(v as Record<string, unknown>)) {
        if (!ACESSOS.includes(String(n))) throw new Error(`access for ${g}: nenhum, ler or escrever`)
        a[g] = String(n)
      }
      r.acessos = a
    } else if (k === 'autonomia') {
      const p = v as { modo?: unknown; regras?: unknown }
      if (!p || typeof p !== 'object') throw new Error('autonomia: {modo, regras}')
      if (p.modo !== null && p.modo !== undefined && !MODOS.includes(p.modo as ModoAutonomia))
        throw new Error(`modo: one of ${MODOS.join(', ')}, or null to inherit`)
      r.autonomia = {
        ...('modo' in p ? { modo: (p.modo as ModoAutonomia | null) ?? null } : {}),
        ...(Array.isArray(p.regras) ? { regras: p.regras } : {}),
      }
    }
  }
  return r as DadosAgente
}

export const NOMES_DE_AGENTE = [
  'Seiva',
  'Tutu',
  'Max',
  'Nina',
  'Rui',
  'Bia',
  'Teo',
  'Lu',
  'Gabi',
  'Duda',
  'Caco',
  'Mel',
  'Juca',
  'Lara',
  'Otto',
  'Malu',
  'Iris',
  'Bento',
  'Zeca',
  'Pipo',
  'Cora',
  'Davi',
  'Nico',
  'Lola',
  'Tito',
  'Fifi',
  'Dora',
  'Beto',
  'Lia',
  'Tom',
  'Juju',
  'Gil',
  'Nara',
  'Vavá',
  'Kika',
  'Dudu',
  'Mara',
  'Lelo',
  'Babi',
  'Rafa',
  'Tati',
  'Lino',
  'Nena',
  'Pepe',
  'Zuza',
  'Cacá',
  'Dadá',
  'Mimi',
  'Fefê',
  'Lalá',
  'Toni',
  'Vivi',
  'Joca',
  'Neca',
  'Bibi',
  'Didi',
  'Lulu',
  'Teca',
  'Noé',
  'Clara',
]

const PAPEIS =
  /\b(dev|devs|agente|bot|assistente|ia|ai|suporte|vendas|financeiro|marketing|backend|frontend|qa|helper|sim|projeto|time)\b/i

export function problemaDoNome(nome: string): string | null {
  const n = nome.trim()
  if (/\d/.test(n)) return 'has a number'
  if (n.split(/\s+/).length > 2) return 'has too many words'
  if (n.length > 14) return 'is long'
  if (PAPEIS.test(n)) return 'is a role, not a name'
  return null
}

export function sugereNomes(usados: string[], quantos = 4, aleatorio?: () => number): string[] {
  const ja = new Set(usados.map((u) => u.toLowerCase()))
  const livres = NOMES_DE_AGENTE.filter((n) => !ja.has(n.toLowerCase()))
  if (aleatorio)
    for (let i = livres.length - 1; i > 0; i--) {
      const j = Math.floor(aleatorio() * (i + 1))
      ;[livres[i], livres[j]] = [livres[j] as string, livres[i] as string]
    }
  return livres.slice(0, quantos)
}

export function limpaAjustes(d: Record<string, unknown>): Record<string, unknown> {
  const r: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(d)) {
    if (v === undefined) continue
    if (!(CAMPOS_AJUSTES as readonly string[]).includes(k))
      throw new Error(`the setting ${k} cannot be changed here`)
    if (k === 'linguagem') {
      if (v !== 'simples' && v !== 'tecnica') throw new Error('linguagem: simples or tecnica')
      r.linguagem = v
    } else if (k === 'visibilidade') {
      if (!['tudo', 'setores', 'proprio'].includes(String(v)))
        throw new Error('visibilidade: tudo, setores or proprio')
      r.visibilidade = v
    } else if (k === 'tetoMensal') {
      if (v !== null && (typeof v !== 'number' || v < 0))
        throw new Error('tetoMensal: a number in US$ or null')
      r.tetoMensal = v
    } else if (k === 'fuso') r.fuso = texto(v, 60, 'fuso')
    else if (k === 'autonomia') {
      const p = v as { modo?: unknown; teto?: unknown; regras?: unknown }
      if (!p || typeof p !== 'object') throw new Error('autonomia: {modo, teto, regras}')
      for (const m of [p.modo, p.teto])
        if (m !== undefined && !MODOS.includes(m as ModoAutonomia))
          throw new Error(`modo: one of ${MODOS.join(', ')}`)
      r.autonomia = Object.fromEntries(
        Object.entries(p).filter(([c]) => ['modo', 'teto', 'regras'].includes(c)),
      )
    }
  }
  return r
}

export function descreveItem(item: ItemGestao, nomeDoAgente: (id: Id) => string): string {
  const campos = (d: object) =>
    Object.keys(d)
      .map((k) => NOME_CAMPO[k] ?? k)
      .join(', ')
  switch (item.tipo) {
    case 'criar_agente':
      return item.dados.funcao
        ? traduz('mgmt.item.createAgentRole', { name: item.dados.nome, role: item.dados.funcao })
        : traduz('mgmt.item.createAgent', { name: item.dados.nome })
    case 'alterar_agente':
      return traduz('mgmt.item.changeAgent', {
        fields: campos(item.dados),
        name: nomeDoAgente(item.agenteId),
      })
    case 'criar_rotina':
      return traduz('mgmt.item.createRoutine', {
        name: item.dados.nome,
        agent: nomeDoAgente(item.agenteId),
        when: item.dados.quando,
      })
    case 'alterar_ajustes':
      return traduz('mgmt.item.changeSettings', { fields: campos(item.dados) })
    case 'convidar_pessoa':
      return traduz('mgmt.item.invite', { email: item.dados.email, role: item.dados.cargo })
    case 'alterar_pessoa':
      return traduz('mgmt.item.changePerson', { fields: campos(item.dados), name: item.alvo })
    case 'remover_pessoa':
      return traduz('mgmt.item.removePerson', { name: item.alvo })
    case 'criar_cargo':
      return traduz('mgmt.item.createRole', { name: item.dados.nome })
    case 'alterar_cargo':
      return traduz('mgmt.item.changeRole', { fields: campos(item.dados), name: item.alvo })
    case 'apagar_cargo':
      return traduz('mgmt.item.deleteRole', { name: item.alvo })
    case 'criar_setor':
      return traduz('mgmt.item.createDepartment', { name: item.dados.nome })
    case 'alterar_setor':
      return traduz('mgmt.item.changeDepartment', { fields: campos(item.dados), name: item.alvo })
    case 'apagar_setor':
      return traduz('mgmt.item.deleteDepartment', { name: item.alvo })
    case 'alterar_cofre':
      return traduz('mgmt.item.changeVault', { fields: campos(item.dados), name: item.alvo })
    case 'apagar_cofre':
      return traduz('mgmt.item.deleteVault', { name: item.alvo })
    case 'alterar_conexao':
      return item.dados.ligada !== undefined && !item.dados.nome
        ? traduz(item.dados.ligada ? 'mgmt.item.turnOnApp' : 'mgmt.item.turnOffApp', { name: item.alvo })
        : traduz('mgmt.item.changeApp', { fields: campos(item.dados), name: item.alvo })
    case 'apagar_conexao':
      return traduz('mgmt.item.disconnectApp', { name: item.alvo })
    case 'alterar_maquina':
      return traduz('mgmt.item.renameMachine', { name: item.alvo, newName: item.dados.nome })
    case 'apagar_maquina':
      return traduz('mgmt.item.deleteMachine', { name: item.alvo })
    case 'criar_canal':
      return traduz('mgmt.item.createChannel', { name: item.dados.nome })
    case 'alterar_canal':
      return traduz('mgmt.item.changeChannel', { fields: campos(item.dados), name: item.alvo })
    case 'apagar_canal':
      return traduz('mgmt.item.deleteChannel', { name: item.alvo })
  }
}

export function resumoDaMudanca(m: Pick<Mudanca, 'acao' | 'alvoTipo' | 'alvoNome' | 'depois'>): string {
  const campos = Object.keys(m.depois)
    .map((k) => NOME_CAMPO[k] ?? k)
    .join(', ')
  const alvo = `${NOME_ALVO[m.alvoTipo] ?? ''} ${m.alvoNome}`.trim()
  if (m.acao === 'criar') {
    if (m.alvoTipo === 'convite') return traduz('mgmt.summary.invited', { name: m.alvoNome })
    return traduz('mgmt.summary.created', { target: alvo })
  }
  if (m.acao === 'apagar')
    return m.alvoTipo === 'pessoa'
      ? traduz('mgmt.summary.removedPerson', { name: m.alvoNome })
      : traduz('mgmt.summary.deleted', { target: alvo })
  if (m.acao === 'desfazer') return traduz('mgmt.summary.undid', { fields: campos, name: m.alvoNome })
  if (m.alvoTipo === 'workspace') return traduz('mgmt.summary.changedWorkspace', { fields: campos })
  return traduz('mgmt.summary.changed', { fields: campos, name: m.alvoNome })
}

export const NOME_CAMPO: Record<string, string> = registroTraduzido({
  nome: 'mgmt.field.nome',
  funcao: 'mgmt.field.funcao',
  instrucoes: 'mgmt.field.instrucoes',
  cor: 'mgmt.field.cor',
  provedor: 'mgmt.field.provedor',
  modelo: 'mgmt.field.modelo',
  esforco: 'mgmt.field.esforco',
  setorId: 'mgmt.field.setorId',
  responsavelId: 'mgmt.field.responsavelId',
  acessos: 'mgmt.field.acessos',
  autonomia: 'mgmt.field.autonomia',
  pausado: 'mgmt.field.pausado',
  limiteMensal: 'mgmt.field.limiteMensal',
  linguagem: 'mgmt.field.linguagem',
  tetoMensal: 'mgmt.field.tetoMensal',
  visibilidade: 'mgmt.field.visibilidade',
  fuso: 'mgmt.field.fuso',
  instrucao: 'mgmt.field.instrucao',
  quando: 'mgmt.field.quando',
  maquinaId: 'mgmt.field.maquinaId',
  cargo: 'mgmt.field.cargo',
  cargos: 'mgmt.field.cargos',
  setores: 'mgmt.field.setores',
  escopo: 'mgmt.field.escopo',
  permissoes: 'mgmt.field.permissoes',
  descricao: 'mgmt.field.descricao',
  substitutoId: 'mgmt.field.substitutoId',
  agentes: 'mgmt.field.agentes',
  expiraEm: 'mgmt.field.expiraEm',
  entram: 'mgmt.field.entram',
  saem: 'mgmt.field.saem',
  ligada: 'mgmt.field.ligada',
  email: 'mgmt.field.email',
})

const ids = (v: unknown, campo: string): Id[] => {
  if (!Array.isArray(v)) throw new Error(`${campo}: a list`)
  return [...new Set(v.map((x) => texto(x, 60, campo)))].slice(0, 200)
}

export function limpaDadosPessoa(d: Record<string, unknown>): DadosPessoa {
  const r: DadosPessoa = {}
  for (const [k, v] of Object.entries(d)) {
    if (v === undefined) continue
    if (k === 'cargo') {
      const cargo = typeof v === 'string' ? cargoEmIngles(v) : v
      if (cargo !== 'admin' && cargo !== 'member')
        throw new Error('cargo: admin or member (the owner role can only be changed on screen, by an owner)')
      r.cargo = cargo
    } else if (k === 'cargos') r.cargos = ids(v, 'cargos')
    else if (k === 'setores') r.setores = ids(v, 'setores')
    else if (k === 'escopo') {
      if (v !== null && !['tudo', 'setores', 'proprio'].includes(String(v)))
        throw new Error('escopo: tudo, setores, proprio or null (the workspace default)')
      r.escopo = v as Escopo | null
    } else throw new Error(`the field ${k} of a person cannot be changed here`)
  }
  return r
}

export function limpaDadosCargo(d: Record<string, unknown>): DadosCargo {
  const r: DadosCargo = {}
  for (const [k, v] of Object.entries(d)) {
    if (v === undefined) continue
    if (k === 'nome') {
      const n = texto(v, 40, 'nome')
      if (!n) throw new Error('empty name')
      if (['dono', 'owner', 'admin', 'membro', 'member', 'todos'].includes(n.toLowerCase()))
        throw new Error(`${n} is a system role; choose another name`)
      r.nome = n
    } else if (k === 'cor') {
      if (!(CORES_BROTO as readonly string[]).includes(String(v)))
        throw new Error(`cor: one of ${CORES_BROTO.join(', ')}`)
      r.cor = String(v)
    } else if (k === 'descricao') r.descricao = texto(v, 200, 'descricao')
    else if (k === 'permissoes') {
      const lista = ids(v, 'permissoes')
      const erradas = lista.filter((x) => !(TODAS_PERMISSOES as string[]).includes(x))
      if (erradas.length)
        throw new Error(`unknown permissions: ${erradas.join(', ')}. Valid: ${TODAS_PERMISSOES.join(', ')}`)
      r.permissoes = lista as Permissao[]
    } else throw new Error(`the field ${k} of a role cannot be changed here`)
  }
  return r
}

export function limpaDadosSetor(d: Record<string, unknown>): DadosSetor {
  const r: DadosSetor = {}
  for (const [k, v] of Object.entries(d)) {
    if (v === undefined) continue
    if (k === 'nome') {
      const n = texto(v, 40, 'nome')
      if (!n) throw new Error('empty name')
      r.nome = n
    } else if (k === 'cor') {
      if (!(CORES_BROTO as readonly string[]).includes(String(v)))
        throw new Error(`cor: one of ${CORES_BROTO.join(', ')}`)
      r.cor = String(v)
    } else if (k === 'responsavelId' || k === 'substitutoId')
      r[k] = v === null || v === '' ? null : texto(v, 60, k)
    else if (k === 'autonomia') {
      const p = v as { modo?: unknown; regras?: unknown }
      if (!p || typeof p !== 'object') throw new Error('autonomia: {modo, regras}')
      if (p.modo !== null && p.modo !== undefined && !MODOS.includes(p.modo as ModoAutonomia))
        throw new Error(`modo: one of ${MODOS.join(', ')}, or null to inherit`)
      r.autonomia = {
        ...('modo' in p ? { modo: (p.modo as ModoAutonomia | null) ?? null } : {}),
        ...(Array.isArray(p.regras) ? { regras: p.regras } : {}),
      } as Partial<PoliticaAutonomia>
    } else throw new Error(`the field ${k} of a department cannot be changed here`)
  }
  return r
}

export function limpaDadosCofre(d: Record<string, unknown>): DadosCofre {
  const r: DadosCofre = {}
  for (const [k, v] of Object.entries(d)) {
    if (v === undefined) continue
    if (k === 'nome') {
      const n = texto(v, 80, 'nome')
      if (!n) throw new Error('empty name')
      r.nome = n
    } else if (k === 'descricao') r.descricao = texto(v, 500, 'descricao')
    else if (k === 'agentes') r.agentes = v === null ? null : ids(v, 'agentes')
    else if (k === 'expiraEm') {
      if (v !== null && (typeof v !== 'number' || v < 0)) throw new Error('expiraEm: a date in ms or null')
      r.expiraEm = v as number | null
    } else if (['valor', 'senha', 'token', 'usuario', 'site'].includes(k))
      throw new Error('the value, login and site of a vault item can only be changed on screen, by a person')
    else throw new Error(`the field ${k} of a vault item cannot be changed here`)
  }
  return r
}

export function valorLegivel(v: unknown): string {
  if (v === null || v === undefined) return '—'
  if (typeof v === 'boolean') return v ? traduz('mgmt.yes') : traduz('mgmt.no')
  if (typeof v === 'string') return v.length > 240 ? `${v.slice(0, 240)}…` : v || '—'
  return JSON.stringify(v).slice(0, 240)
}
