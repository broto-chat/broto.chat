import { hostname } from 'node:os'
import type { Db } from '@broto/db'
import {
  type Agent,
  describeError,
  type Id,
  type Notice,
  type Order,
  type Run,
  type Workspace,
} from '@broto/types'
import { ProcessManager } from '@broto/types/processes'
import type { AccountOptions } from '../accounts'
import type { Apps } from '../apps'
import { type BrakePolicy, Brakes, DEFAULT_BRAKES } from '../brakes'
import type { RunBridge } from '../demandUnderBridge'
import type { Provider } from '../history'
import { contextBudget, readLocalContext } from '../localRuntimes'
import type { ManagementHooks } from '../management/check'
import type { Embeddings } from '../memoryIndex'
import type { PolicyRepeat } from '../repeat'
import type { NetworkOptions } from '../safeDestination'
import { hideSecrets } from '../tools/common'
import type { VectorMemory } from '../vectorMemory'
import { consoleLog, type EngineLog, now } from './common'

export interface EngineOptions {
  db: Db
  dataDir: string
  avisa: (workspaceId: Id, notice: Notice) => void
  chave: (workspaceId: Id, name: string) => string | undefined
  contas?: AccountOptions | undefined
  segundoPlanoPorWorkspace?: number
  automaticasPorWorkspace?: number
  ollamaUrl: string
  claudeBin: string
  codexBin?: string
  openaiBase?: string | undefined
  openaiKeyWithheld?: (workspaceId: Id) => boolean
  redeContasIa?: ((baseAddress: string) => NetworkOptions) | undefined
  tempoProvedorMs?: number
  repeticao?: PolicyRepeat
  dorme?: (ms: number, signal?: AbortSignal) => Promise<void>
  limiteFerramentas?: number
  tempoFerramentaMs?: number
  embeddings?: { modelo?: string; fabrica?: (url: string, model: string) => Embeddings }
  provedorDe?: (agent: Agent) => Provider
  apps?: Apps
  paralelas?: number
  paralelasLocais?: number
  maxVoltas?: number
  maquinas?: EngineMachines
  maquinaPadrao?: (ws: Workspace) => Promise<Id | null> | Id | null
  registraErro?: (wsId: Id, error: { tipo: string; mensagem: string }, where: string) => void
  log?: EngineLog
  cofre?: (itemId: Id) => Promise<string | null>
  ganchos?: ManagementHooks
  enderecoPonte?: () => string
  workerId?: string
  leaseMs?: number
  comandos?: { segundos: number; maxSaidaKb: number }
  juntaMs?: number
  urlPublica?: string
  freios?: Partial<BrakePolicy>
}

export type NewEvent = Parameters<Db['createEvent']>[0]

export interface EngineMachines {
  enabled(machineId: Id): boolean
  request<T = unknown>(machineId: Id, order: Order, ms?: number): Promise<T>
  assumedBy(machineId: Id, agentId: Id): Id | null
  wait(machineId: Id, signal?: AbortSignal): Promise<void>
}

const LOG_FIELD_LIMIT = 8000

function withoutVaultValues(log: EngineLog): EngineLog {
  const clean = (fields?: Record<string, unknown>) => {
    const agent = fields?.agente
    if (!fields || typeof agent !== 'string') return fields
    return Object.fromEntries(
      Object.entries(fields).map(([k, v]) => [
        k,
        typeof v === 'string' ? hideSecrets(agent, v).slice(0, LOG_FIELD_LIMIT) : v,
      ]),
    )
  }
  return {
    info: (m, f) => log.info(m, clean(f)),
    warn: (m, f) => log.warn(m, clean(f)),
    error: (m, f) => log.error(m, clean(f)),
  }
}

export abstract class BaseEngine {
  protected impressaoDoPedido = new Map<string, string>()

  approvalPrint(approvalId: Id): string | undefined {
    return this.impressaoDoPedido.get(approvalId)
  }

  protected readonly o: EngineOptions

  protected readonly emCurso = new Map<Id, AbortController>()

  protected readonly parandoWs = new Set<Id>()

  protected relogio: ReturnType<typeof setInterval> | null = null

  readonly processos = new ProcessManager()

  protected conferindoVigias = false

  protected readonly resumindo = new Set<string>()

  protected batimento: ReturnType<typeof setInterval> | null = null

  protected readonly timers = new Set<ReturnType<typeof setTimeout>>()

  protected encerrado = false

  readonly workerId: string

  protected readonly leaseMs: number

  protected readonly juntaMs: number

  protected readonly freios: Brakes

  protected readonly pontes = new Map<string, RunBridge>()

  protected get log(): EngineLog {
    return withoutVaultValues(this.o.log ?? consoleLog)
  }

  constructor(o: EngineOptions) {
    this.o = o
    this.workerId = o.workerId ?? `${hostname()}:${process.pid}:${Math.random().toString(36).slice(2, 8)}`
    this.leaseMs = o.leaseMs ?? 60_000
    this.juntaMs = o.juntaMs ?? 800
    this.freios = new Brakes({ ...DEFAULT_BRAKES, ...o.freios })
  }

  protected get db() {
    return this.o.db
  }

  bridge(token: string): RunBridge | null {
    return this.pontes.get(token) ?? null
  }

  protected async waitDecision(approvalId: Id, signal?: AbortSignal) {
    const end = Date.now() + 30 * 60_000
    while (Date.now() < end && !signal?.aborted) {
      const app = this.db.approval(approvalId)
      if (app && app.estado === 'expired') return 'expired'
      if (app && app.estado !== 'pending') return app.estado
      await new Promise((r) => setTimeout(r, 1000))
    }
    return 'expirou'
  }

  protected notify(ws: Id, a: Notice) {
    this.o.avisa(ws, a)
  }

  get capacidade() {
    return this.o.paralelas ?? 4
  }

  protected trava: { motivo: string; desde: number } | null = null

  get travado(): { motivo: string; desde: number } | null {
    return this.trava
  }

  lock(reason: string): Run[] {
    if (this.trava) return []
    this.trava = { motivo: reason, desde: now() }
    const ids = [...this.emCurso.keys()]
    for (const ctrl of this.emCurso.values()) ctrl.abort()
    this.db.returnForQueue(ids)
    const stopped = ids.map((id) => this.db.getRun(id)).filter((e): e is Run => Boolean(e))
    for (const e of stopped) {
      this.state(e.workspaceId, e.agenteId, 'idle')
      this.notify(e.workspaceId, { tipo: 'execucao', execucao: e })
    }
    return stopped
  }

  unlock() {
    if (!this.trava) return false
    this.trava = null
    this.enqueue()
    return true
  }

  enqueue(e?: Run) {
    if (e) this.notify(e.workspaceId, { tipo: 'execucao', execucao: e })
    queueMicrotask(() => {
      if (this.encerrado) return
      try {
        this.processa()
      } catch (e) {
        this.log.error('queue processing failed', { erro: describeError(e) })
      }
    })
  }

  receive(d: NewEvent) {
    const wait = d.tipo === 'message' ? this.juntaMs : 0
    const r = this.db.createEvent({ ...d, prontoEm: d.prontoEm ?? now() + wait })
    if (r.novo) {
      if (wait) this.after(wait + 5, () => this.enqueue())
      else this.enqueue()
    }
    return r
  }

  protected locaisRodando = 0

  protected esperaLocal: (() => void)[] = []

  protected ctxLocal = new Map<string, { t: number; ate: number }>()

  protected async localBudget(agent: Agent, ws: Workspace): Promise<number | undefined> {
    if (agent.provedor !== 'ollama' || this.o.provedorDe) return undefined
    const base = `${this.o.chave(ws.id, 'OLLAMA_URL') ?? this.o.ollamaUrl}`
    const k = `${base}|${agent.modelo}`
    let c = this.ctxLocal.get(k)
    if (!c || c.ate < now()) {
      const t = await readLocalContext(base, agent.modelo)
      c = t ? { t, ate: now() + 5 * 60_000 } : undefined
      if (c) this.ctxLocal.set(k, c)
      else this.ctxLocal.delete(k)
    }
    return c ? contextBudget(c.t) : undefined
  }

  protected reductions(conversationId: Id, agentId: Id): unknown {
    try {
      return this.o.db.conversationReductions(conversationId, agentId)
    } catch {
      return null
    }
  }

  protected state(ws: Id, agentId: Id, state: Agent['estado'], activity = '') {
    const a = this.db.setState(agentId, state, activity)
    if (a) this.notify(ws, { tipo: 'agente', agente: a })
    if (state === 'replied' || state === 'failed') {
      this.after(8000, () => {
        const current = this.db.agent(agentId)
        if (current?.estado === state) this.state(ws, agentId, 'idle')
      })
    }
  }

  protected avisosDeLimite = new Set<string>()

  protected readonly pares = new Map<string, number[]>()
  protected readonly julgando = new Set<Promise<unknown>>()

  readonly trabalhoLiberado = new Set<Id>()

  protected readonly comVolta = new Set<Id>()

  protected readonly marcaDaVolta = new Map<Id, string>()

  protected curando = false

  protected vetoriais = new Map<string, VectorMemory>()

  protected after(ms: number, fn: () => void) {
    if (this.encerrado) return
    const t = setTimeout(() => {
      this.timers.delete(t)
      if (this.encerrado) return
      try {
        fn()
      } catch (e) {
        this.log.error('late task failed', { erro: describeError(e) })
      }
    }, ms)
    t.unref?.()
    this.timers.add(t)
  }

  protected abstract processa(): void
}
