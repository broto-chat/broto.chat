import {
  type Approval,
  type EventSchedule,
  type Id,
  looksLikeSecret,
  type Message,
  NOTCH_LIMITS,
  type NotchAgent,
  type NotchInput,
  type NotchReaction,
  type NotchRequest,
  type NotchRun,
  type Run,
} from '@broto/types'
import { currentLocale, tr } from '../i18n'
import { line, type NotchPhoto, type NotchServer, notchAppearance, notchRequest } from './notchServer'

export const JUNCAO_MS = 250
export const WAITS_MS = [1000, 2000, 4000, 8000, 15_000, 30_000] as const
export const WITHOUT_DATA_MS = 70_000
export const ESTAVEL_MS = 30_000
export const MAX_RUNS = 3
export const MIN_NOTICE_MS = 45_000
export const INBOX_MS = 1500
export const SPEECH_MS = 180_000
export const REASON_MS = 3000
const NOTICE_WEIGHT: Record<NotchReaction, number> = { pedido: 0, falha: 1, entrega: 2 }

const ACTIVE = new Set(['queued', 'running', 'waiting'])

export type OpenFlow = (
  url: string,
  init: { signal: AbortSignal; headers: Record<string, string> },
) => Promise<{ status: number; body: ReadableStream<Uint8Array> | null }>

export interface DepsAssinante {
  servidor: () => NotchServer | null
  fluxo: OpenFlow
  envia: (m: NotchInput) => void
  registra: (text: string) => void
  aoReuniaoComecando?: (evento: EventSchedule) => void
  agora?: () => number
  espera?: (ms: number, fn: () => void) => () => void
}

export class SseReader {
  private resto = ''
  private evento = 'message'
  private dado: string[] = []

  constructor(private readonly aoEvento: (evento: string, data: string) => void) {}

  push(piece: string) {
    this.resto += piece
    for (;;) {
      const end = this.resto.indexOf('\n')
      if (end === -1) return
      const l = this.resto.slice(0, end).replace(/\r$/, '')
      this.resto = this.resto.slice(end + 1)
      if (l === '') {
        if (this.dado.length) this.aoEvento(this.evento, this.dado.join('\n'))
        this.evento = 'message'
        this.dado = []
      } else if (l.startsWith('event:')) this.evento = l.slice(6).trim()
      else if (l.startsWith('data:')) this.dado.push(l.slice(5).replace(/^ /, ''))
    }
  }
}

type Mark = 'estado' | 'pedidos' | 'execucoes' | 'braco'

interface News {
  reacao: NotchReaction
  texto: string
}

export class AssinanteNotch {
  private ativo = false
  private geracao = 0
  private aborta: AbortController | null = null
  private solta: (() => void) | null = null
  private cancelaEspera: (() => void) | null = null
  private cancelaJuncao: (() => void) | null = null
  private cancelaMorto: (() => void) | null = null

  private servidor: NotchServer | null = null
  private agentes = new Map<Id, { nome: string; pausado: boolean; cor?: string; chapeu?: string; ws: Id }>()
  private pedidos = new Map<Id, { ws: Id; p: NotchRequest }>()
  private execucoes = new Map<Id, Run>()
  private daCaixa = new Map<Id, NotchRequest[]>()
  private releCaixa = new Map<Id, () => void>()
  private workspaces: Id[] = []
  private bracos = new Map<Id, Id>()
  private escolhido: Id | null = null
  private conversaRapida: Id | null = null
  private falaPendente: { n: number; conversaId: Id; cancela: () => void } | null = null
  private cancelaMotivo: (() => void) | null = null

  private sujo = new Set<Mark>()
  private novidades: News[] = []
  private ultimoAviso = Number.NEGATIVE_INFINITY
  private cancelaAviso: (() => void) | null = null
  private ultimoEnvio = new Map<Mark, string>()
  private bracoMostrado: string | null = null
  private ultimaJuncao = Number.NEGATIVE_INFINITY

  private readonly agora: () => number
  private readonly espera: (ms: number, fn: () => void) => () => void

  constructor(private readonly deps: DepsAssinante) {
    this.agora = deps.agora ?? Date.now
    this.espera =
      deps.espera ??
      ((ms, fn) => {
        const t = setTimeout(fn, ms)
        return () => clearTimeout(t)
      })
  }

  get ligado() {
    return this.ativo
  }

  get servidorAtual(): NotchServer | null {
    return this.ativo ? this.servidor : null
  }

  enable() {
    if (this.ativo) return
    this.ativo = true
    this.restart()
  }

  disable() {
    this.ativo = false
    this.geracao++
    this.target()
    this.cancelaJuncao?.()
    this.cancelaJuncao = null
    this.servidor = null
    this.agentes.clear()
    this.pedidos.clear()
    this.execucoes.clear()
    this.daCaixa.clear()
    for (const c of this.releCaixa.values()) c()
    this.releCaixa.clear()
    this.workspaces = []
    this.bracos.clear()
    this.conversaRapida = null
    this.endSpeech()
    this.sujo.clear()
    this.novidades = []
    this.cancelaAviso?.()
    this.cancelaAviso = null
    this.ultimoEnvio.clear()
    this.bracoMostrado = null
  }

  changeWorkspace(id: Id | null) {
    if (id === this.escolhido) return
    const before = this.ws
    this.escolhido = id
    if (this.ws === before) return
    this.conversaRapida = null
    this.endSpeech('erro')
    this.novidades = []
    for (const m of ['estado', 'pedidos', 'execucoes', 'braco'] as const) this.sujo.add(m)
    if (this.ativo) this.schedule()
  }

  get ws(): Id | null {
    if (this.escolhido && this.workspaces.includes(this.escolhido)) return this.escolhido
    return this.workspaces.find((w) => this.bracos.has(w)) ?? this.workspaces[0] ?? null
  }

  private get braco(): { workspaceId: Id; agenteId: Id } | null {
    const ws = this.ws
    const agentId = ws ? this.bracos.get(ws) : undefined
    return ws && agentId ? { workspaceId: ws, agenteId: agentId } : null
  }

  private endSpeech(state?: 'erro', text?: string) {
    const f = this.falaPendente
    this.cancelaMotivo?.()
    this.cancelaMotivo = null
    if (!f) return
    f.cancela()
    this.falaPendente = null
    if (text) this.deps.envia({ v: 1, tipo: 'fala', n: f.n, estado: 'respondeu', texto: text })
    else if (state) this.deps.envia({ v: 1, tipo: 'fala', n: f.n, estado: state })
  }

  async speak(n: number, text: string) {
    const reply = (state: 'enviando' | 'recusada' | 'erro') =>
      this.deps.envia({ v: 1, tipo: 'fala', n, estado: state })
    if (looksLikeSecret(text)) return reply('recusada')
    const arm = this.braco
    const server = this.servidor
    if (!this.ativo || !arm || !server || this.falaPendente) return reply('erro')
    reply('enviando')
    const g = this.geracao
    const conversation = await server.speech(arm.workspaceId, text)
    if (!this.valid(g)) return
    if (!conversation) return reply('erro')
    this.conversaRapida = conversation
    const cancel = this.espera(SPEECH_MS, () => {
      if (this.falaPendente?.n !== n) return
      this.falaPendente = null
      this.cancelaMotivo?.()
      this.cancelaMotivo = null
      reply('erro')
    })
    this.falaPendente = { n, conversaId: conversation, cancela: cancel }
  }

  async reload() {
    const server = this.servidor
    if (!server || !this.ativo) return
    for (const ws of [...this.daCaixa.keys()]) await this.readInbox(server, ws)
  }

  acordou() {
    if (!this.ativo) return
    this.restart()
  }

  private valid(g: number) {
    return this.ativo && g === this.geracao
  }

  private target() {
    this.aborta?.abort()
    this.aborta = null
    this.cancelaEspera?.()
    this.cancelaEspera = null
    this.cancelaMorto?.()
    this.cancelaMorto = null
    const s = this.solta
    this.solta = null
    s?.()
  }

  private restart() {
    this.geracao++
    this.target()
    void this.cycle(this.geracao)
  }

  private async cycle(g: number) {
    let failures = 0
    while (this.valid(g)) {
      let estavel = false
      try {
        const server = this.deps.servidor()
        if (!server) throw new Error('no server address')
        const photo = await server.photo()
        if (!this.valid(g)) return
        this.servidor = server
        this.applyPhoto(photo)
        const since = this.agora()
        const reason = await this.escuta(g, server, photo.workspaces)
        estavel = this.agora() - since >= ESTAVEL_MS
        if (reason === 'recarregar') this.deps.registra(tr('notch.log.serverReload'))
      } catch (error) {
        if (!this.valid(g)) return
        this.deps.registra(tr('notch.log.noServer', { erro: (error as Error).message }))
      }
      if (!this.valid(g)) return
      failures = estavel ? 0 : failures + 1
      await this.sleep(g, WAITS_MS[Math.min(Math.max(failures - 1, 0), WAITS_MS.length - 1)] ?? 30_000)
    }
  }

  private sleep(g: number, ms: number): Promise<void> {
    return new Promise((ok) => {
      if (!this.valid(g)) return ok()
      this.solta = ok
      this.cancelaEspera = this.espera(ms, () => {
        this.cancelaEspera = null
        this.solta = null
        ok()
      })
    })
  }

  private escuta(g: number, server: NotchServer, workspaces: Id[]): Promise<'caiu' | 'recarregar'> {
    const ac = new AbortController()
    this.aborta = ac
    return new Promise((ok) => {
      let end = false
      const finish = (reason: 'caiu' | 'recarregar') => {
        if (end) return
        end = true
        this.cancelaMorto?.()
        this.cancelaMorto = null
        ac.abort()
        ok(reason)
      }
      const watcher = () => {
        this.cancelaMorto?.()
        this.cancelaMorto = this.espera(WITHOUT_DATA_MS, () => {
          this.deps.registra(tr('notch.log.serverSilent'))
          finish('caiu')
        })
      }
      watcher()
      if (!workspaces.length) return finish('caiu')
      for (const ws of workspaces) {
        void this.flow(g, server, ws, ac.signal, watcher, finish)
      }
    })
  }

  private async flow(
    g: number,
    server: NotchServer,
    ws: Id,
    signal: AbortSignal,
    watcher: () => void,
    finish: (m: 'caiu' | 'recarregar') => void,
  ) {
    try {
      const r = await this.deps.fluxo(server.urlApi(`/w/${encodeURIComponent(ws)}/events`), {
        signal,
        headers: { accept: 'text/event-stream' },
      })
      if (r.status !== 200 || !r.body) throw new Error(`eventos ${r.status}`)
      watcher()
      const leitor = new SseReader((evento, data) => {
        if (!this.valid(g)) return
        if (evento === 'recarregar') return finish('recarregar')
        if (evento === 'aviso') this.notice(ws, data)
      })
      const dec = new TextDecoder()
      const reader = r.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        watcher()
        leitor.push(dec.decode(value, { stream: true }))
      }
      if (this.valid(g)) finish('caiu')
    } catch (error) {
      if (signal.aborted || !this.valid(g)) return
      this.deps.registra(tr('notch.log.connDropped', { erro: (error as Error).message }))
      finish('caiu')
    }
  }

  private applyPhoto(f: NotchPhoto) {
    this.agentes = new Map(
      f.agentes.map((a) => [
        a.id,
        { nome: a.nome, pausado: Boolean(a.pausado), cor: a.cor, chapeu: a.chapeu, ws: a.workspaceId },
      ]),
    )
    const ofWhich = (id: Id) => this.servidor?.workspaceOf(id) ?? f.workspaces[0] ?? ''
    this.pedidos = new Map(f.pedidos.map((p) => [p.id, { ws: ofWhich(p.id), p }]))
    this.execucoes = new Map(f.execucoes.filter((e) => ACTIVE.has(e.estado)).map((e) => [e.id, e]))
    this.daCaixa = new Map(f.daCaixa)
    this.workspaces = [...f.workspaces]
    this.bracos = new Map(f.bracos)
    this.novidades = []
    for (const m of ['estado', 'pedidos', 'execucoes', 'braco'] as const) this.sujo.add(m)
    this.schedule()
  }

  private scheduleInbox(ws: Id) {
    if (this.releCaixa.has(ws)) return
    const server = this.servidor
    if (!server) return
    this.releCaixa.set(
      ws,
      this.espera(INBOX_MS, () => {
        this.releCaixa.delete(ws)
        void this.readInbox(server, ws)
      }),
    )
  }

  private async readInbox(server: NotchServer, ws: Id) {
    const g = this.geracao
    const names = new Map(
      [...this.agentes].map(([id, a]) => [id, { nome: a.nome, cor: a.cor, chapeu: a.chapeu }]),
    )
    const list = await server.ofInbox(ws, names)
    if (!this.valid(g) || !list) return
    const before = new Set((this.daCaixa.get(ws) ?? []).map((p) => p.id))
    this.daCaixa.set(ws, list)
    for (const p of list) if (!before.has(p.id)) this.account('pedido', `${p.agente} pergunta: ${p.texto}`)
    this.sujo.add('pedidos').add('estado')
    this.schedule()
  }

  private message(ws: Id, conversationId: Id | undefined, m: Message | undefined, fresh: boolean) {
    this.scheduleInbox(ws)
    if (!fresh || !m || !conversationId || (m.autorTipo !== 'agent' && m.autorTipo !== 'system')) return
    const error = (m.partes ?? []).find((p) => p.tipo === 'error') as { texto?: string } | undefined
    const text = line(
      m.texto || (error?.texto ? tr('notch.cannotReply', { texto: error.texto }) : ''),
      NOTCH_LIMITS.fala,
    )
    if (!text) return
    const f = this.falaPendente
    if (f && f.conversaId === conversationId) {
      this.endSpeech(undefined, text)
      return
    }
    if (m.autorTipo !== 'agent') return
    if (conversationId === this.conversaRapida && m.autorId === this.braco?.agenteId)
      this.account('entrega', text)
  }

  private notice(ws: Id, data: string) {
    let a: { tipo?: string } & Record<string, unknown>
    try {
      a = JSON.parse(data)
    } catch {
      return
    }
    switch (a.tipo) {
      case 'agente': {
        const agentEntry = a.agente as
          | { id?: Id; nome?: string; pausado?: boolean; cor?: string; chapeu?: string }
          | undefined
        if (!agentEntry?.id || !agentEntry.nome) return
        this.agentes.set(agentEntry.id, {
          nome: agentEntry.nome,
          pausado: Boolean(agentEntry.pausado),
          cor: agentEntry.cor,
          chapeu: agentEntry.chapeu,
          ws,
        })
        this.sujo.add('estado')
        break
      }
      case 'execucao': {
        const e = a.execucao as Run | undefined
        if (!e?.id) return
        this.getRun(e)
        break
      }
      case 'aprovacao': {
        const approval = a.aprovacao as Approval | undefined
        if (!approval?.id) return
        this.approval(ws, approval)
        break
      }
      case 'mensagem':
      case 'mensagem-alterada':
        this.message(
          ws,
          a.conversaId as Id | undefined,
          a.mensagem as Message | undefined,
          a.tipo === 'mensagem',
        )
        break
      case 'proposta':
        this.scheduleInbox(ws)
        return
      case 'reuniao-comecando':
        if (a.evento) this.deps.aoReuniaoComecando?.(a.evento as EventSchedule)
        return
      default:
        return
    }
    this.schedule()
  }

  private name(agentId: Id) {
    return this.agentes.get(agentId)?.nome ?? 'Agente'
  }

  private getRun(e: Run) {
    const before = this.execucoes.get(e.id)
    if (ACTIVE.has(e.estado)) this.execucoes.set(e.id, e)
    else this.execucoes.delete(e.id)
    this.sujo.add('estado')
    this.sujo.add('execucoes')
    const f = this.falaPendente
    if (f && e.conversaId === f.conversaId && (e.estado === 'failed' || e.estado === 'stopped')) {
      if (e.estado === 'stopped') this.endSpeech('erro')
      else
        this.cancelaMotivo ??= this.espera(REASON_MS, () => {
          this.cancelaMotivo = null
          this.endSpeech('erro')
        })
    }
    if (!before || e.workspaceId !== this.ws) return
    if (e.estado === 'ready') this.react(e.agenteId, 'entrega', e.titulo || tr('notch.done'))
    else if (e.estado === 'failed') this.react(e.agenteId, 'falha', e.titulo || tr('notch.failed'))
  }

  private approval(ws: Id, approval: Approval) {
    const havia = this.pedidos.has(approval.id)
    const p =
      approval.estado === 'pending'
        ? notchRequest(approval, this.name(approval.agenteId), this.agentes.get(approval.agenteId))
        : null
    if (!p) {
      if (this.pedidos.delete(approval.id)) this.sujo.add('pedidos').add('estado')
      return
    }
    this.pedidos.set(approval.id, { ws, p })
    this.servidor?.remember(approval.id, ws)
    this.sujo.add('pedidos').add('estado')
    if (!havia && ws === this.ws) this.react(approval.agenteId, 'pedido', p.texto)
  }

  private react(agentId: Id, reaction: NotchReaction, text: string) {
    const name = this.name(agentId)
    const t = line(text, NOTCH_LIMITS.texto)
    if (!t) return
    const phrase =
      reaction === 'pedido'
        ? tr('notch.asks', { nome: name, texto: t })
        : reaction === 'falha'
          ? tr('notch.stuck', { nome: name, texto: t })
          : tr('notch.finished', { nome: name, texto: t })
    this.account(reaction, phrase)
  }

  private account(reaction: NotchReaction, text: string) {
    this.novidades.push({ reacao: reaction, texto: text })
    if (this.novidades.length > 50) this.novidades.shift()
  }

  private notify() {
    if (!this.novidades.length) return
    const miss = MIN_NOTICE_MS - (this.agora() - this.ultimoAviso)
    if (miss > 0) {
      this.cancelaAviso ??= this.espera(miss, () => {
        this.cancelaAviso = null
        this.schedule()
      })
      return
    }
    const list = this.novidades
    this.novidades = []
    let escolhida = list[0] as News
    for (const n of list) if (NOTICE_WEIGHT[n.reacao] <= NOTICE_WEIGHT[escolhida.reacao]) escolhida = n
    const more = list.length - 1
    const text = more
      ? `${escolhida.texto} (+${more} ${more === 1 ? 'novidade' : 'novidades'})`
      : escolhida.texto
    this.ultimoAviso = this.agora()
    this.deps.envia({
      v: 1,
      tipo: 'reacao',
      agente: line(this.armName(), NOTCH_LIMITS.nome),
      reacao: escolhida.reacao,
      texto: line(text, NOTCH_LIMITS.texto),
    })
  }

  private armName() {
    return this.braco ? this.name(this.braco.agenteId) : 'Seiva'
  }

  private buildArm(): NotchInput | null {
    const b = this.braco
    const a = b ? this.agentes.get(b.agenteId) : undefined
    const name = a ? line(a.nome, NOTCH_LIMITS.nome) : ''
    if (!b || !name) return null
    const working = new Set<Id>()
    for (const e of this.runsFromHere()) if (e.estado !== 'waiting') working.add(e.agenteId)
    return {
      v: 1,
      tipo: 'braco',
      nome: name,
      ...notchAppearance(a),
      trabalhando: Math.min(working.size, 9999),
    }
  }

  private allRequests(): NotchRequest[] {
    const ws = this.ws
    const list = [...this.pedidos.values()].filter((x) => x.ws === ws).map((x) => x.p)
    list.push(...((ws && this.daCaixa.get(ws)) || []))
    return list
  }

  private runsFromHere(): Run[] {
    const ws = this.ws
    return [...this.execucoes.values()].filter((e) => e.workspaceId === ws)
  }

  private schedule() {
    if (this.cancelaJuncao) return
    const miss = JUNCAO_MS - (this.agora() - this.ultimaJuncao)
    if (miss <= 0) return this.merge()
    this.cancelaJuncao = this.espera(miss, () => {
      this.cancelaJuncao = null
      this.merge()
    })
  }

  private merge() {
    this.ultimaJuncao = this.agora()
    const dirty = this.sujo
    this.sujo = new Set()
    if (dirty.has('braco') || dirty.has('estado')) {
      const b = this.buildArm()
      const who = this.braco ? `${this.braco.workspaceId}|${this.braco.agenteId}` : null
      if (b && who !== this.bracoMostrado) {
        if (this.bracoMostrado) this.deps.envia({ v: 1, tipo: 'esquecer' })
        this.bracoMostrado = who
      }
      if (b) this.send('braco', b)
    }
    if (dirty.has('estado')) this.send('estado', this.buildState())
    if (dirty.has('pedidos'))
      this.send('pedidos', {
        v: 1,
        tipo: 'pedidos',
        lista: this.allRequests().slice(0, NOTCH_LIMITS.pedidos),
      })
    if (dirty.has('execucoes')) this.send('execucoes', this.buildRuns())
    this.notify()
  }

  private send(mark: Mark, m: NotchInput) {
    const s = JSON.stringify(m)
    if (this.ultimoEnvio.get(mark) === s) return
    this.ultimoEnvio.set(mark, s)
    this.deps.envia(m)
  }

  private buildState(): NotchInput {
    const fromHere = this.runsFromHere()
    const withRequest = new Set<Id>()
    for (const e of fromHere) if (e.estado === 'waiting') withRequest.add(e.agenteId)
    const working = new Set<Id>()
    for (const e of fromHere) if (e.estado !== 'waiting') working.add(e.agenteId)
    const ws = this.ws
    const weight = { trabalhando: 0, esperando: 1, dormindo: 2 } as const
    const time: NotchAgent[] = []
    for (const [id, a] of this.agentes) {
      if (a.pausado || a.ws !== ws) continue
      const name = line(a.nome, NOTCH_LIMITS.nome)
      if (!name) continue
      const state = working.has(id) ? 'trabalhando' : withRequest.has(id) ? 'esperando' : 'dormindo'
      time.push({ id, nome: name, estado: state, ...notchAppearance(a) })
    }
    time.sort((x, y) => weight[x.estado] - weight[y.estado] || x.nome.localeCompare(y.nome, currentLocale()))
    return {
      v: 1,
      tipo: 'estado',
      time: time.slice(0, NOTCH_LIMITS.time),
      pedeVoce: Math.min(this.allRequests().length, 9999),
    }
  }

  private buildRuns(): NotchInput {
    const byAgent = new Map<Id, Run>()
    for (const e of this.runsFromHere()) {
      if (e.estado !== 'running') continue
      const current = byAgent.get(e.agenteId)
      if (!current || e.atualizadoEm > current.atualizadoEm) byAgent.set(e.agenteId, e)
    }
    const list: NotchRun[] = [...byAgent.values()]
      .sort((a, b) => b.atualizadoEm - a.atualizadoEm)
      .slice(0, MAX_RUNS)
      .map((e) => ({
        id: e.id,
        agente: line(this.name(e.agenteId), NOTCH_LIMITS.nome) || 'Agente',
        passo: currentStep(e),
      }))
    return { v: 1, tipo: 'execucoes', lista: list }
  }
}

export function currentStep(e: Pick<Run, 'passos' | 'titulo'>): string {
  const steps = e.passos ?? []
  const p = [...steps].reverse().find((x) => x.estado === 'rodando') ?? steps[steps.length - 1]
  return line(p?.texto ?? '', NOTCH_LIMITS.passo) || line(e.titulo ?? '', NOTCH_LIMITS.passo) || 'Trabalhando'
}
