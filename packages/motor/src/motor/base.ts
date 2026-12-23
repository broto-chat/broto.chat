import { hostname } from 'node:os'
import type { Banco } from '@broto/db'
import {
  type Agente,
  type Aviso,
  descreveErro,
  type Execucao,
  type Id,
  type Ordem,
  type Verificacao,
  type Workspace,
} from '@broto/tipos'
import { GerenteDeProcessos } from '@broto/tipos/processos'
import type { Apps } from '../apps'
import type { OpcoesContas } from '../contas'
import type { OpcoesRede } from '../destinoSeguro'
import { FREIOS_PADRAO, Freios, type PoliticaFreios } from '../freios'
import type { GanchosGestao } from '../gestao/confere'
import type { Provedor } from '../historico'
import type { Embeddings } from '../indiceMemoria'
import type { MemoriaVetorial } from '../memoriaVetorial'
import type { PonteDaExecucao } from '../ponteSobDemanda'
import type { PoliticaRepete } from '../repete'
import { lerContextoLocal, orcamentoDeContexto } from '../runtimesLocais'
import { agora } from './comum'

export interface OpcoesMotor {
  db: Banco
  dataDir: string
  avisa: (workspaceId: Id, aviso: Aviso) => void
  chave: (workspaceId: Id, nome: string) => string | undefined
  contas?: OpcoesContas | undefined
  segundoPlanoPorWorkspace?: number
  automaticasPorWorkspace?: number
  ollamaUrl: string
  claudeBin: string
  codexBin?: string
  openaiBase?: string | undefined
  redeContasIa?: ((enderecoBase: string) => OpcoesRede) | undefined
  tempoProvedorMs?: number
  repeticao?: PoliticaRepete
  dorme?: (ms: number, sinal?: AbortSignal) => Promise<void>
  limiteFerramentas?: number
  tempoFerramentaMs?: number
  embeddings?: { modelo?: string; fabrica?: (url: string, modelo: string) => Embeddings }
  provedorDe?: (agente: Agente) => Provedor
  apps?: Apps
  paralelas?: number
  paralelasLocais?: number
  maxVoltas?: number
  maquinas?: MaquinasDoMotor
  maquinaPadrao?: (ws: Workspace) => Promise<Id | null> | Id | null
  registraErro?: (wsId: Id, erro: { tipo: string; mensagem: string }, onde: string) => void
  cofre?: (itemId: Id) => Promise<string | null>
  ganchos?: GanchosGestao
  enderecoPonte?: () => string
  workerId?: string
  leaseMs?: number
  comandos?: { segundos: number; maxSaidaKb: number }
  juntaMs?: number
  urlPublica?: string
  freios?: Partial<PoliticaFreios>
}

export type NovoEvento = Parameters<Banco['criaEvento']>[0]

export interface MaquinasDoMotor {
  ligada(maquinaId: Id): boolean
  pede<T = unknown>(maquinaId: Id, ordem: Ordem, ms?: number): Promise<T>
  assumidaPor(maquinaId: Id, agenteId: Id): Id | null
  espera?(maquinaId: Id, sinal?: AbortSignal): Promise<void>
}

export abstract class MotorBase {
  protected impressaoDoPedido = new Map<string, string>()

  impressaoDaAprovacao(aprovacaoId: Id): string | undefined {
    return this.impressaoDoPedido.get(aprovacaoId)
  }

  protected readonly o: OpcoesMotor

  protected readonly emCurso = new Map<Id, AbortController>()

  protected readonly parandoWs = new Set<Id>()

  protected relogio: ReturnType<typeof setInterval> | null = null

  readonly processos = new GerenteDeProcessos()

  protected conferindoVigias = false

  protected readonly resumindo = new Set<string>()

  protected batimento: ReturnType<typeof setInterval> | null = null

  protected readonly timers = new Set<ReturnType<typeof setTimeout>>()

  protected encerrado = false

  readonly workerId: string

  protected readonly leaseMs: number

  protected readonly juntaMs: number

  protected readonly freios: Freios

  protected readonly pontes = new Map<string, PonteDaExecucao>()

  constructor(o: OpcoesMotor) {
    this.o = o
    this.workerId = o.workerId ?? `${hostname()}:${process.pid}:${Math.random().toString(36).slice(2, 8)}`
    this.leaseMs = o.leaseMs ?? 60_000
    this.juntaMs = o.juntaMs ?? 800
    this.freios = new Freios({ ...FREIOS_PADRAO, ...o.freios })
  }

  protected get db() {
    return this.o.db
  }

  ponte(token: string): PonteDaExecucao | null {
    return this.pontes.get(token) ?? null
  }

  protected async esperaDecisao(aprovacaoId: Id, sinal?: AbortSignal) {
    const fim = Date.now() + 30 * 60_000
    while (Date.now() < fim && !sinal?.aborted) {
      const ap = this.db.aprovacao(aprovacaoId)
      if (ap && ap.estado === 'expired') return 'expired'
      if (ap && ap.estado !== 'pending') return ap.estado
      await new Promise((r) => setTimeout(r, 1000))
    }
    return 'expirou'
  }

  protected avisa(ws: Id, a: Aviso) {
    this.o.avisa(ws, a)
  }

  get capacidade() {
    return this.o.paralelas ?? 4
  }

  protected trava: { motivo: string; desde: number } | null = null

  get travado(): { motivo: string; desde: number } | null {
    return this.trava
  }

  travar(motivo: string): Execucao[] {
    if (this.trava) return []
    this.trava = { motivo, desde: agora() }
    const ids = [...this.emCurso.keys()]
    for (const ctrl of this.emCurso.values()) ctrl.abort()
    this.db.devolveParaFila(ids)
    const paradas = ids.map((id) => this.db.execucao(id)).filter((e): e is Execucao => Boolean(e))
    for (const e of paradas) {
      this.estado(e.workspaceId, e.agenteId, 'parado')
      this.avisa(e.workspaceId, { tipo: 'execucao', execucao: e })
    }
    return paradas
  }

  destravar() {
    if (!this.trava) return false
    this.trava = null
    this.enfileira()
    return true
  }

  enfileira(e?: Execucao) {
    if (e) this.avisa(e.workspaceId, { tipo: 'execucao', execucao: e })
    queueMicrotask(() => {
      if (this.encerrado) return
      try {
        this.processa()
      } catch (e) {
        console.error('[motor] falha ao processar a fila:', descreveErro(e))
      }
    })
  }

  recebe(d: NovoEvento) {
    const espera = d.tipo === 'message' ? this.juntaMs : 0
    const r = this.db.criaEvento({ ...d, prontoEm: d.prontoEm ?? agora() + espera })
    if (r.novo) {
      if (espera) this.depois(espera + 5, () => this.enfileira())
      else this.enfileira()
    }
    return r
  }

  protected locaisRodando = 0

  protected esperaLocal: (() => void)[] = []

  protected ctxLocal = new Map<string, { t: number; ate: number }>()

  protected async orcamentoLocal(agente: Agente, ws: Workspace): Promise<number | undefined> {
    if (agente.provedor !== 'ollama' || this.o.provedorDe) return undefined
    const base = `${this.o.chave(ws.id, 'OLLAMA_URL') ?? this.o.ollamaUrl}`
    const k = `${base}|${agente.modelo}`
    let c = this.ctxLocal.get(k)
    if (!c || c.ate < agora()) {
      const t = await lerContextoLocal(base, agente.modelo)
      c = t ? { t, ate: agora() + 5 * 60_000 } : undefined
      if (c) this.ctxLocal.set(k, c)
      else this.ctxLocal.delete(k)
    }
    return c ? orcamentoDeContexto(c.t) : undefined
  }

  protected reducoes(conversaId: Id, agenteId: Id): unknown {
    try {
      return this.o.db.reducoesConversa(conversaId, agenteId)
    } catch {
      return null
    }
  }

  protected estado(ws: Id, agenteId: Id, estado: Agente['estado'], atividade = '') {
    const a = this.db.defineEstado(agenteId, estado, atividade)
    if (a) this.avisa(ws, { tipo: 'agente', agente: a })
    if (estado === 'respondeu' || estado === 'falhou') {
      this.depois(8000, () => {
        const atual = this.db.agente(agenteId)
        if (atual?.estado === estado) this.estado(ws, agenteId, 'parado')
      })
    }
  }

  protected avisosDeLimite = new Set<string>()

  protected ultimaVerificacao: Verificacao = { permitir: true, motivo: '' }

  protected readonly pares = new Map<string, number[]>()
  protected readonly julgando = new Set<Promise<unknown>>()

  readonly trabalhoLiberado = new Set<Id>()

  protected readonly comVolta = new Set<Id>()

  protected readonly marcaDaVolta = new Map<Id, string>()

  protected curando = false

  protected vetoriais = new Map<string, MemoriaVetorial>()

  protected depois(ms: number, fn: () => void) {
    if (this.encerrado) return
    const t = setTimeout(() => {
      this.timers.delete(t)
      if (this.encerrado) return
      try {
        fn()
      } catch (e) {
        console.error('[motor] tarefa atrasada falhou:', descreveErro(e))
      }
    }, ms)
    t.unref?.()
    this.timers.add(t)
  }

  protected abstract processa(): void
}
