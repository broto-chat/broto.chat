import {
  type Agent,
  APPS_CATALOG,
  type BrotoEvent,
  type Connection,
  type Conversation,
  DEFAULT_ACCESSES,
  DEFAULT_SPEECH_WHO,
  type Delivery,
  type Department,
  describeGithubWhen,
  EMPTY_POLICY,
  type Machine,
  type Memory,
  type Message,
  type Notice,
  type Participant,
  type Routine,
  type Run,
  type Skill,
  type Task,
  type VaultItem,
  type WikiPage,
} from '@broto/types'
import { explain, next } from '@broto/types/cron'
import {
  agents,
  connections,
  conversations,
  DEMO_TOOLS,
  deliveries,
  departments,
  disks,
  eu,
  events,
  listeners,
  machines,
  memories,
  messages,
  newId,
  notify,
  now,
  pages,
  participants,
  routines,
  runs,
  skills,
  tasks,
  vault,
  ws,
} from './state'

export function createConnection(app: string, d: Partial<Connection> = {}): Connection {
  const m = APPS_CATALOG.find((x) => x.id === app)
  const name = d.nome ?? m?.nome ?? 'App'
  const base = (app === 'mcp' ? name : app)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 24)
  let slug = base || 'app'
  for (let i = 2; connections.some((c) => c.slug === slug); i++) slug = `${base}${i}`
  const c: Connection = {
    id: newId('cx'),
    workspaceId: ws.id,
    app,
    nome: name,
    slug,
    transporte: m?.transporte ?? 'http',
    url: m?.url ?? '',
    args: m?.args ?? [],
    autenticacao: m?.autenticacao ?? 'none',
    estado: 'connected',
    erro: null,
    ferramentas: DEMO_TOOLS[app] ?? DEMO_TOOLS.mcp ?? [],
    criadoEm: now(),
    atualizadoEm: now(),
    ...d,
    cabecalhos: d.cabecalhos ?? [],
  }
  connections.push(c)
  return c
}

export const appConnection = (a: Agent, app: string) =>
  connections.find(
    (c) => c.app === app && c.estado === 'connected' && (a.acessos[`app:${c.id}`] ?? 'nenhum') !== 'nenhum',
  )

export class DemoSource {
  onerror: ((e: Event) => void) | null = null
  private ls = new Map<string, Set<(e: MessageEvent) => void>>()
  private ouvinte = (a: Notice) => this.fire('aviso', a)
  constructor(_url: string) {
    listeners.add(this.ouvinte)
    setTimeout(() => this.fire('pronto', {}), 30)
  }
  addEventListener(type: string, f: (e: MessageEvent) => void) {
    if (!this.ls.has(type)) this.ls.set(type, new Set())
    this.ls.get(type)?.add(f)
  }
  removeEventListener(type: string, f: (e: MessageEvent) => void) {
    this.ls.get(type)?.delete(f)
  }
  close() {
    listeners.delete(this.ouvinte)
  }
  private fire(type: string, data: unknown) {
    const ev = new MessageEvent(type, { data: JSON.stringify(data) })
    for (const f of this.ls.get(type) ?? []) f(ev)
  }
}

export function register(
  type: string,
  summary: string,
  actor: { tipo: BrotoEvent['atorTipo']; id: string | null },
  data: Record<string, unknown> = {},
) {
  events.unshift({
    id: newId('ev'),
    workspaceId: ws.id,
    tipo: type,
    atorTipo: actor.tipo,
    atorId: actor.id,
    iniciador: actor.tipo === 'person' ? 'person' : 'unrecorded',
    iniciadorId: actor.tipo === 'person' ? actor.id : null,
    resumo: summary,
    dados: data,
    criadoEm: now(),
  })
}

export const disk = (agentId: string) => {
  let d = disks.get(agentId)
  if (!d) {
    d = new Map()
    disks.set(agentId, d)
  }
  return d
}

export function createAgent(d: Partial<Agent> & { nome: string }, createdIn = now()): Agent {
  const a: Agent = {
    id: d.id ?? newId('ag'),
    workspaceId: ws.id,
    nome: d.nome,
    funcao: d.funcao ?? '',
    cor: d.cor ?? 'ouro',
    expressao: d.expressao ?? 'neutre',
    instrucoes: d.instrucoes ?? '',
    provedor: d.provedor ?? 'anthropic',
    modelo: d.modelo ?? 'claude-sonnet-5-5',
    esforco: d.esforco ?? 'medium',
    reserva: d.reserva ?? null,
    acessos: { ...DEFAULT_ACCESSES, ...(d.acessos ?? {}) },
    sempreAprovado: d.sempreAprovado ?? [],
    autonomia: d.autonomia ?? { ...EMPTY_POLICY },
    estado: d.estado ?? 'idle',
    estadoDesde: createdIn,
    atividade: d.atividade ?? '',
    responsavelId: d.responsavelId === undefined ? eu.id : d.responsavelId,
    setorId: d.setorId ?? null,
    respondeA: d.respondeA ?? null,
    quemFala: d.quemFala ?? DEFAULT_SPEECH_WHO,
    criadoPor: d.responsavelId ?? eu.id,
    maquinaId: d.maquinaId ?? null,
    pausado: d.pausado ?? false,
    somenteLocal: false,
    modeloReserva: [],
    contaIaId: null,
    politicaTroca: 'ask',
    limiteMensal: d.limiteMensal ?? null,
    limiteExecucoes: d.limiteExecucoes ?? null,
    sitesLiberados: d.sitesLiberados ?? null,
    chapeu: d.chapeu ?? 'nenhum',
    arquivado: false,
    criadoEm: createdIn,
  }
  agents.push(a)
  return a
}

export const agent = (id: string) => agents.find((a) => a.id === id) ?? null

export const agentByName = (name: string) =>
  agents.find((a) => !a.arquivado && a.nome.toLowerCase() === name.toLowerCase()) ?? null

export function setState(a: Agent, state: Agent['estado'], activity = '') {
  a.estado = state
  a.estadoDesde = now()
  a.atividade = activity
  notify({ tipo: 'agente', agente: a })
  if (state === 'replied' || state === 'failed') {
    setTimeout(() => {
      if (a.estado === state) setState(a, 'idle')
    }, 8000)
  }
}

export function createConversation(
  type: Conversation['tipo'],
  name: string,
  parts: Participant[],
  extra: { id?: string; descricao?: string; agenteId?: string | null; criadoEm?: number } = {},
) {
  const c = {
    id: extra.id ?? newId('cv'),
    workspaceId: ws.id,
    tipo: type,
    nome: name,
    descricao: extra.descricao ?? '',
    agenteId: extra.agenteId ?? null,
    criadoEm: extra.criadoEm ?? now(),
    lidaEm: now(),
  }
  conversations.push(c)
  participants.set(c.id, parts)
  return c
}

export function direct(a: Agent) {
  const c = conversations.find((x) => x.tipo === 'direct' && x.agenteId === a.id)
  if (c) return c
  return createConversation(
    'direct',
    a.nome,
    [
      { tipo: 'person', id: eu.id },
      { tipo: 'agent', id: a.id },
    ],
    { agenteId: a.id, id: `cv-dm-${a.id}` },
  )
}

export const addParticipant = (conversationId: string, p: Participant) => {
  const l = participants.get(conversationId) ?? []
  if (!l.some((x) => x.tipo === p.tipo && x.id === p.id)) l.push(p)
  participants.set(conversationId, l)
}

export function createMessage(
  d: Pick<Message, 'conversaId' | 'autorTipo' | 'autorId' | 'texto'> &
    Partial<Pick<Message, 'threadId' | 'partes' | 'execucaoId' | 'criadoEm'>>,
): Message {
  const m: Message = {
    id: newId('m'),
    threadId: null,
    partes: [],
    execucaoId: null,
    criadoEm: now(),
    ...d,
  }
  messages.push(m)
  return m
}

export function conversationForList(c: (typeof conversations)[number]): Conversation {
  const { lidaEm, ...resto } = c
  const top = messages.filter((m) => m.conversaId === c.id && !m.threadId)
  return {
    ...resto,
    ultimaEm: top.reduce((x, m) => Math.max(x, m.criadoEm), 0) || c.criadoEm,
    naoLidas: top.filter((m) => m.criadoEm > lidaEm && !(m.autorTipo === 'person' && m.autorId === eu.id))
      .length,
    previa: (() => {
      const u = top.reduce<Message | null>((x, m) => (!x || m.criadoEm > x.criadoEm ? m : x), null)
      return u ? { texto: u.texto.slice(0, 160), autorTipo: u.autorTipo, autorId: u.autorId } : null
    })(),
  }
}

export function createRun(
  d: Pick<Run, 'agenteId' | 'pedido'> &
    Partial<
      Pick<Run, 'conversaId' | 'threadId' | 'tarefaId' | 'rotinaId' | 'titulo' | 'criadoEm' | 'pessoaId'>
    >,
): Run {
  const e: Run = {
    id: newId('ex'),
    workspaceId: ws.id,
    conversaId: null,
    threadId: null,
    tarefaId: null,
    rotinaId: null,
    titulo: d.titulo ?? summaryOf(d.pedido),
    estado: 'queued',
    passos: [],
    tokensEntrada: 0,
    tokensSaida: 0,
    erro: null,
    delegacaoId: null,
    tentativas: 0,
    tentarEm: null,
    provedor: null,
    modelo: null,
    contaId: null,
    criadoEm: now(),
    atualizadoEm: now(),
    pessoaId: agent(d.agenteId)?.responsavelId ?? null,
    ...d,
  }
  runs.unshift(e)
  return e
}

export const summaryOf = (t: string) => {
  const s = t
    .replace(/@[\p{L}\d_-]+/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
  return s.length > 60 ? `${s.slice(0, 57)}…` : s || 'Pedido'
}

export function createTask(d: Partial<Task> & { titulo: string }): Task {
  const t: Task = {
    id: newId('tf'),
    workspaceId: ws.id,
    numero: tasks.reduce((x, y) => Math.max(x, y.numero), 0) + 1,
    descricao: '',
    estado: 'todo',
    agenteId: null,
    criadaPor: eu.id,
    conversaId: null,
    prioridade: 'normal',
    arquivada: false,
    comentarios: [],
    plano: [],
    provas: [],
    progresso: [],
    continuar: true,
    voltas: 0,
    criadoEm: now(),
    atualizadoEm: now(),
    ...d,
    prazo: d.prazo ?? null,
  }
  tasks.push(t)
  return t
}

export function createRoutine(
  d: Partial<Routine> & Pick<Routine, 'agenteId' | 'nome' | 'quando' | 'instrucao'>,
): Routine {
  const r: Routine = {
    id: newId('rt'),
    workspaceId: ws.id,
    conversaId: null,
    ativa: true,
    proximaEm:
      d.proximaEm !== undefined || d.quando === 'once' || d.gatilho === 'webhook'
        ? (d.proximaEm ?? null)
        : next(d.quando, now(), ws.ajustes.fuso),
    ultimaEm: null,
    ultimoEstado: null,
    gatilho: 'schedule',
    token: null,
    temEndereco: d.gatilho === 'webhook',
    criadoEm: now(),
    ...d,
  }
  routines.push(r)
  return r
}

export const withDescription = (r: Routine) => ({
  ...r,
  descricao:
    r.gatilho === 'webhook'
      ? 'when the address is called'
      : r.gatilho === 'github'
        ? describeGithubWhen(r.quando)
        : r.quando === 'once'
          ? 'once'
          : explain(r.quando),
})

export function createMemory(a: Agent, text: string, origin: Memory['origem'], createdIn = now()) {
  const m: Memory = {
    id: newId('me'),
    workspaceId: ws.id,
    agenteId: a.id,
    texto: text,
    origem: origin,
    estado: 'active',
    criadoEm: createdIn,
  }
  memories.push(m)
  return m
}

export function createDemoMachine(
  name: string,
  type: Machine['tipo'],
  enabled: boolean,
  createdIn = now(),
): Machine {
  const mq: Machine = {
    id: newId('mq'),
    workspaceId: ws.id,
    nome: name,
    tipo: type,
    estado: enabled ? 'connected' : 'new',
    sistema: enabled
      ? {
          so: 'Linux',
          host: type === 'server' ? 'broto-servidor' : 'notebook-enrick',
          cpus: type === 'server' ? 4 : 8,
          memoriaMb: type === 'server' ? 8192 : 16384,
          tela: true,
          navegador: true,
          versao: '0.1.0',
        }
      : null,
    ultimoSinal: enabled ? now() : null,
    saiuSemAviso: false,
    erro: null,
    nuvem: null,
    criadoEm: createdIn,
  }
  machines.push(mq)
  return mq
}

export function createDemoVaultItem(
  d: Partial<VaultItem> & Pick<VaultItem, 'tipo' | 'nome'>,
  createdIn = now(),
): VaultItem {
  const it: VaultItem = {
    id: newId('cf'),
    workspaceId: ws.id,
    tipo: d.tipo,
    nome: d.nome,
    site: d.site ?? '',
    usuario: d.usuario ?? '',
    descricao: d.descricao ?? '',
    agentes: d.agentes ?? null,
    expiraEm: d.expiraEm ?? null,
    criadoPor: eu.id,
    criadoEm: createdIn,
    atualizadoEm: createdIn,
    usadoEm: d.usadoEm ?? null,
  }
  vault.push(it)
  return it
}

export const slugName = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60)

export function freeSlug(base: string) {
  let s = base || 'pagina'
  for (let i = 2; pages.some((p) => p.slug === s); i++) s = `${base}-${i}`
  return s
}

export const sortPages = () =>
  pages.sort((x, y) => Number(y.fixada) - Number(x.fixada) || y.atualizadoEm - x.atualizadoEm)

export function createPage(
  title: string,
  body: string,
  author: { tipo: WikiPage['autorTipo']; id: string },
  d: Partial<WikiPage> = {},
) {
  const p: WikiPage = {
    id: newId('wk'),
    workspaceId: ws.id,
    slug: freeSlug(slugName(title)),
    titulo: title,
    corpo: body,
    autorTipo: author.tipo,
    autorId: author.id,
    editorTipo: author.tipo,
    editorId: author.id,
    fixada: false,
    sempre: false,
    tipo: 'nota',
    resumo: '',
    tags: [],
    setorId: null,
    estado: 'active',
    proposta: null,
    criadoEm: now(),
    atualizadoEm: now(),
    revisadaEm: d.atualizadoEm ?? now(),
    ...d,
  }
  pages.push(p)
  sortPages()
  return p
}

export const skillName = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^\/+/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)

export function createSkill(d: Partial<Skill> & Pick<Skill, 'nome' | 'titulo' | 'instrucao'>) {
  const h: Skill = {
    id: newId('hb'),
    workspaceId: ws.id,
    agenteId: null,
    descricao: '',
    usos: 0,
    criadoEm: now(),
    atualizadoEm: now(),
    ...d,
  }
  skills.push(h)
  return h
}

export function createDelivery(a: Agent, path: string, title: string, content: string, runId: string | null) {
  disk(a.id).set(path, content)
  const e: Delivery = {
    id: newId('en'),
    workspaceId: ws.id,
    agenteId: a.id,
    execucaoId: runId,
    titulo: title,
    formato: path.split('.').pop() ?? 'md',
    caminho: path,
    tamanho: new Blob([content]).size,
    fixada: false,
    criadoEm: now(),
  }
  deliveries.unshift(e)
  notify({ tipo: 'entrega', entrega: e })
  return e
}

export function deliveryFile(id: string) {
  const e = deliveries.find((x) => x.id === id)
  if (!e) return null
  return { titulo: e.titulo, caminho: e.caminho, conteudo: disk(e.agenteId).get(e.caminho) ?? '' }
}

export function agentFile(agentId: string, path: string) {
  const c = disk(agentId).get(path)
  return c === undefined ? null : { titulo: path.split('/').pop() ?? path, caminho: path, conteudo: c }
}

export function createDemoDepartment(
  name: string,
  color: string,
  responsibleId: string | null,
  createdIn = now(),
): Department {
  const s: Department = {
    id: newId('st'),
    workspaceId: ws.id,
    nome: name,
    cor: color,
    responsavelId: responsibleId,
    substitutoId: null,
    supervisorId: null,
    autonomia: { ...EMPTY_POLICY },
    ordem: departments.length,
    criadoEm: createdIn,
  }
  departments.push(s)
  return s
}
