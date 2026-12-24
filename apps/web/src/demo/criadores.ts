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
} from '@broto/tipos'
import { explain, next } from '@broto/tipos/cron'
import {
  agentes,
  agora,
  avisa,
  cofre,
  conexoes,
  conversas,
  discos,
  entregas,
  eu,
  eventos,
  execucoes,
  FERRAMENTAS_DEMO,
  habilidades,
  maquinas,
  memorias,
  mensagens,
  novoId,
  ouvintes,
  paginas,
  participantes,
  rotinas,
  setores,
  tarefas,
  ws,
} from './estado'

export function criaConexao(app: string, d: Partial<Connection> = {}): Connection {
  const m = APPS_CATALOG.find((x) => x.id === app)
  const nome = d.nome ?? m?.nome ?? 'App'
  const base = (app === 'mcp' ? nome : app)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 24)
  let slug = base || 'app'
  for (let i = 2; conexoes.some((c) => c.slug === slug); i++) slug = `${base}${i}`
  const c: Connection = {
    id: novoId('cx'),
    workspaceId: ws.id,
    app,
    nome,
    slug,
    transporte: m?.transporte ?? 'http',
    url: m?.url ?? '',
    args: m?.args ?? [],
    autenticacao: m?.autenticacao ?? 'none',
    estado: 'connected',
    erro: null,
    ferramentas: FERRAMENTAS_DEMO[app] ?? FERRAMENTAS_DEMO.mcp ?? [],
    criadoEm: agora(),
    atualizadoEm: agora(),
    ...d,
    cabecalhos: d.cabecalhos ?? [],
  }
  conexoes.push(c)
  return c
}

export const conexaoDoApp = (a: Agent, app: string) =>
  conexoes.find(
    (c) => c.app === app && c.estado === 'connected' && (a.acessos[`app:${c.id}`] ?? 'nenhum') !== 'nenhum',
  )

export class FonteDemo {
  onerror: ((e: Event) => void) | null = null
  private ls = new Map<string, Set<(e: MessageEvent) => void>>()
  private ouvinte = (a: Notice) => this.dispara('aviso', a)
  constructor(_url: string) {
    ouvintes.add(this.ouvinte)
    setTimeout(() => this.dispara('pronto', {}), 30)
  }
  addEventListener(tipo: string, f: (e: MessageEvent) => void) {
    if (!this.ls.has(tipo)) this.ls.set(tipo, new Set())
    this.ls.get(tipo)?.add(f)
  }
  removeEventListener(tipo: string, f: (e: MessageEvent) => void) {
    this.ls.get(tipo)?.delete(f)
  }
  close() {
    ouvintes.delete(this.ouvinte)
  }
  private dispara(tipo: string, dados: unknown) {
    const ev = new MessageEvent(tipo, { data: JSON.stringify(dados) })
    for (const f of this.ls.get(tipo) ?? []) f(ev)
  }
}

export function registra(
  tipo: string,
  resumo: string,
  ator: { tipo: BrotoEvent['atorTipo']; id: string | null },
  dados: Record<string, unknown> = {},
) {
  eventos.unshift({
    id: novoId('ev'),
    workspaceId: ws.id,
    tipo,
    atorTipo: ator.tipo,
    atorId: ator.id,
    iniciador: ator.tipo === 'person' ? 'person' : 'unrecorded',
    iniciadorId: ator.tipo === 'person' ? ator.id : null,
    resumo,
    dados,
    criadoEm: agora(),
  })
}

export const disco = (agenteId: string) => {
  let d = discos.get(agenteId)
  if (!d) {
    d = new Map()
    discos.set(agenteId, d)
  }
  return d
}

export function criaAgente(d: Partial<Agent> & { nome: string }, criadoEm = agora()): Agent {
  const a: Agent = {
    id: d.id ?? novoId('ag'),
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
    estadoDesde: criadoEm,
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
    criadoEm,
  }
  agentes.push(a)
  return a
}

export const agente = (id: string) => agentes.find((a) => a.id === id) ?? null

export const agentePorNome = (nome: string) =>
  agentes.find((a) => !a.arquivado && a.nome.toLowerCase() === nome.toLowerCase()) ?? null

export function defineEstado(a: Agent, estado: Agent['estado'], atividade = '') {
  a.estado = estado
  a.estadoDesde = agora()
  a.atividade = atividade
  avisa({ tipo: 'agente', agente: a })
  if (estado === 'replied' || estado === 'failed') {
    setTimeout(() => {
      if (a.estado === estado) defineEstado(a, 'idle')
    }, 8000)
  }
}

export function criaConversa(
  tipo: Conversation['tipo'],
  nome: string,
  parts: Participant[],
  extra: { id?: string; descricao?: string; agenteId?: string | null; criadoEm?: number } = {},
) {
  const c = {
    id: extra.id ?? novoId('cv'),
    workspaceId: ws.id,
    tipo,
    nome,
    descricao: extra.descricao ?? '',
    agenteId: extra.agenteId ?? null,
    criadoEm: extra.criadoEm ?? agora(),
    lidaEm: agora(),
  }
  conversas.push(c)
  participantes.set(c.id, parts)
  return c
}

export function direta(a: Agent) {
  const c = conversas.find((x) => x.tipo === 'direct' && x.agenteId === a.id)
  if (c) return c
  return criaConversa(
    'direct',
    a.nome,
    [
      { tipo: 'person', id: eu.id },
      { tipo: 'agent', id: a.id },
    ],
    { agenteId: a.id, id: `cv-dm-${a.id}` },
  )
}

export const adicionaParticipante = (conversaId: string, p: Participant) => {
  const l = participantes.get(conversaId) ?? []
  if (!l.some((x) => x.tipo === p.tipo && x.id === p.id)) l.push(p)
  participantes.set(conversaId, l)
}

export function criaMensagem(
  d: Pick<Message, 'conversaId' | 'autorTipo' | 'autorId' | 'texto'> &
    Partial<Pick<Message, 'threadId' | 'partes' | 'execucaoId' | 'criadoEm'>>,
): Message {
  const m: Message = {
    id: novoId('m'),
    threadId: null,
    partes: [],
    execucaoId: null,
    criadoEm: agora(),
    ...d,
  }
  mensagens.push(m)
  return m
}

export function conversaParaLista(c: (typeof conversas)[number]): Conversation {
  const { lidaEm, ...resto } = c
  const topo = mensagens.filter((m) => m.conversaId === c.id && !m.threadId)
  return {
    ...resto,
    ultimaEm: topo.reduce((x, m) => Math.max(x, m.criadoEm), 0) || c.criadoEm,
    naoLidas: topo.filter((m) => m.criadoEm > lidaEm && !(m.autorTipo === 'person' && m.autorId === eu.id))
      .length,
    previa: (() => {
      const u = topo.reduce<Message | null>((x, m) => (!x || m.criadoEm > x.criadoEm ? m : x), null)
      return u ? { texto: u.texto.slice(0, 160), autorTipo: u.autorTipo, autorId: u.autorId } : null
    })(),
  }
}

export function criaExecucao(
  d: Pick<Run, 'agenteId' | 'pedido'> &
    Partial<
      Pick<Run, 'conversaId' | 'threadId' | 'tarefaId' | 'rotinaId' | 'titulo' | 'criadoEm' | 'pessoaId'>
    >,
): Run {
  const e: Run = {
    id: novoId('ex'),
    workspaceId: ws.id,
    conversaId: null,
    threadId: null,
    tarefaId: null,
    rotinaId: null,
    titulo: d.titulo ?? resumoDe(d.pedido),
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
    criadoEm: agora(),
    atualizadoEm: agora(),
    pessoaId: agente(d.agenteId)?.responsavelId ?? null,
    ...d,
  }
  execucoes.unshift(e)
  return e
}

export const resumoDe = (t: string) => {
  const s = t
    .replace(/@[\p{L}\d_-]+/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
  return s.length > 60 ? `${s.slice(0, 57)}…` : s || 'Pedido'
}

export function criaTarefa(d: Partial<Task> & { titulo: string }): Task {
  const t: Task = {
    id: novoId('tf'),
    workspaceId: ws.id,
    numero: tarefas.reduce((x, y) => Math.max(x, y.numero), 0) + 1,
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
    criadoEm: agora(),
    atualizadoEm: agora(),
    ...d,
    prazo: d.prazo ?? null,
  }
  tarefas.push(t)
  return t
}

export function criaRotina(
  d: Partial<Routine> & Pick<Routine, 'agenteId' | 'nome' | 'quando' | 'instrucao'>,
): Routine {
  const r: Routine = {
    id: novoId('rt'),
    workspaceId: ws.id,
    conversaId: null,
    ativa: true,
    proximaEm:
      d.proximaEm !== undefined || d.quando === 'once' || d.gatilho === 'webhook'
        ? (d.proximaEm ?? null)
        : next(d.quando, agora(), ws.ajustes.fuso),
    ultimaEm: null,
    ultimoEstado: null,
    gatilho: 'schedule',
    token: null,
    temEndereco: d.gatilho === 'webhook',
    criadoEm: agora(),
    ...d,
  }
  rotinas.push(r)
  return r
}

export const comDescricao = (r: Routine) => ({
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

export function criaMemoria(a: Agent, texto: string, origem: Memory['origem'], criadoEm = agora()) {
  const m: Memory = {
    id: novoId('me'),
    workspaceId: ws.id,
    agenteId: a.id,
    texto,
    origem,
    estado: 'active',
    criadoEm,
  }
  memorias.push(m)
  return m
}

export function criaMaquinaDemo(
  nome: string,
  tipo: Machine['tipo'],
  ligada: boolean,
  criadoEm = agora(),
): Machine {
  const mq: Machine = {
    id: novoId('mq'),
    workspaceId: ws.id,
    nome,
    tipo,
    estado: ligada ? 'connected' : 'new',
    sistema: ligada
      ? {
          so: 'Linux',
          host: tipo === 'server' ? 'broto-servidor' : 'notebook-enrick',
          cpus: tipo === 'server' ? 4 : 8,
          memoriaMb: tipo === 'server' ? 8192 : 16384,
          tela: true,
          navegador: true,
          versao: '0.1.0',
        }
      : null,
    ultimoSinal: ligada ? agora() : null,
    saiuSemAviso: false,
    erro: null,
    nuvem: null,
    criadoEm,
  }
  maquinas.push(mq)
  return mq
}

export function criaItemCofreDemo(
  d: Partial<VaultItem> & Pick<VaultItem, 'tipo' | 'nome'>,
  criadoEm = agora(),
): VaultItem {
  const it: VaultItem = {
    id: novoId('cf'),
    workspaceId: ws.id,
    tipo: d.tipo,
    nome: d.nome,
    site: d.site ?? '',
    usuario: d.usuario ?? '',
    descricao: d.descricao ?? '',
    agentes: d.agentes ?? null,
    expiraEm: d.expiraEm ?? null,
    criadoPor: eu.id,
    criadoEm,
    atualizadoEm: criadoEm,
    usadoEm: d.usadoEm ?? null,
  }
  cofre.push(it)
  return it
}

export const nomeDeSlug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60)

export function slugLivre(base: string) {
  let s = base || 'pagina'
  for (let i = 2; paginas.some((p) => p.slug === s); i++) s = `${base}-${i}`
  return s
}

export const ordenaPaginas = () =>
  paginas.sort((x, y) => Number(y.fixada) - Number(x.fixada) || y.atualizadoEm - x.atualizadoEm)

export function criaPagina(
  titulo: string,
  corpo: string,
  autor: { tipo: WikiPage['autorTipo']; id: string },
  d: Partial<WikiPage> = {},
) {
  const p: WikiPage = {
    id: novoId('wk'),
    workspaceId: ws.id,
    slug: slugLivre(nomeDeSlug(titulo)),
    titulo,
    corpo,
    autorTipo: autor.tipo,
    autorId: autor.id,
    editorTipo: autor.tipo,
    editorId: autor.id,
    fixada: false,
    sempre: false,
    tipo: 'nota',
    resumo: '',
    tags: [],
    setorId: null,
    estado: 'active',
    proposta: null,
    criadoEm: agora(),
    atualizadoEm: agora(),
    revisadaEm: d.atualizadoEm ?? agora(),
    ...d,
  }
  paginas.push(p)
  ordenaPaginas()
  return p
}

export const nomeDeHabilidade = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^\/+/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)

export function criaHabilidade(d: Partial<Skill> & Pick<Skill, 'nome' | 'titulo' | 'instrucao'>) {
  const h: Skill = {
    id: novoId('hb'),
    workspaceId: ws.id,
    agenteId: null,
    descricao: '',
    usos: 0,
    criadoEm: agora(),
    atualizadoEm: agora(),
    ...d,
  }
  habilidades.push(h)
  return h
}

export function criaEntrega(
  a: Agent,
  caminho: string,
  titulo: string,
  conteudo: string,
  execucaoId: string | null,
) {
  disco(a.id).set(caminho, conteudo)
  const e: Delivery = {
    id: novoId('en'),
    workspaceId: ws.id,
    agenteId: a.id,
    execucaoId,
    titulo,
    formato: caminho.split('.').pop() ?? 'md',
    caminho,
    tamanho: new Blob([conteudo]).size,
    fixada: false,
    criadoEm: agora(),
  }
  entregas.unshift(e)
  avisa({ tipo: 'entrega', entrega: e })
  return e
}

export function arquivoDeEntrega(id: string) {
  const e = entregas.find((x) => x.id === id)
  if (!e) return null
  return { titulo: e.titulo, caminho: e.caminho, conteudo: disco(e.agenteId).get(e.caminho) ?? '' }
}

export function arquivoDeAgente(agenteId: string, caminho: string) {
  const c = disco(agenteId).get(caminho)
  return c === undefined ? null : { titulo: caminho.split('/').pop() ?? caminho, caminho, conteudo: c }
}

export function criaSetorDemo(
  nome: string,
  cor: string,
  responsavelId: string | null,
  criadoEm = agora(),
): Department {
  const s: Department = {
    id: novoId('st'),
    workspaceId: ws.id,
    nome,
    cor,
    responsavelId,
    substitutoId: null,
    supervisorId: null,
    autonomia: { ...EMPTY_POLICY },
    ordem: setores.length,
    criadoEm,
  }
  setores.push(s)
  return s
}
