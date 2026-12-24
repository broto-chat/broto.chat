import { execFile, spawn } from 'node:child_process'
import {
  NOTCH_MAX_LINE,
  NOTCH_VERSION,
  type NotchDecisionResult,
  type NotchInput,
  type NotchOutput,
  type NotchRequest,
  readNotchOutput,
  writeNotch,
} from '@broto/types'
import { tr } from '../i18n'
import { ABSENT_VERSION } from './notchServer'

export const RECONNECT_MAX = 3
export const RECONNECT_WAITS_MS = [1000, 2000, 4000] as const
export const STANDING_MS = 60_000

export type NotchAction =
  | { tipo: 'permitir' | 'recusar'; id: string; versao: string }
  | { tipo: 'responder'; id: string; opcao: number }
  | { tipo: 'falar'; n: number; texto: string }
  | { tipo: 'abrir'; id: string | null }
  | { tipo: 'esconder' }

export type BridgeState = 'desligada' | 'ligando' | 'pronta' | 'esperando' | 'desistiu'

export interface NotchProcess {
  write(text: string): void
  onRead(fn: (piece: string) => void): void
  onExit(fn: () => void): void
  encerra(): void
}

export interface BridgeDeps {
  inicia: () => NotchProcess
  registra: (text: string) => void
  aoAgir: (action: NotchAction) => void
  aoReuniao?: (m: NotchOutput) => void
  agora?: () => number
  espera?: (ms: number, fn: () => void) => () => void
}

export class LineReader {
  private resto = ''
  private descartando = false

  constructor(
    private readonly aoLinha: (line: string) => void,
    private readonly aoLonga: () => void,
    private readonly max = NOTCH_MAX_LINE,
  ) {}

  push(piece: string) {
    let text = piece
    for (;;) {
      const end = text.indexOf('\n')
      if (end === -1) {
        if (this.descartando) return
        this.resto += text
        if (this.resto.length > this.max) {
          this.resto = ''
          this.descartando = true
          this.aoLonga()
        }
        return
      }
      const part = text.slice(0, end)
      text = text.slice(end + 1)
      if (this.descartando) {
        this.descartando = false
        continue
      }
      const line = (this.resto + part).replace(/\r$/, '')
      this.resto = ''
      if (line.length > this.max) {
        this.aoLonga()
        continue
      }
      if (line.trim()) this.aoLinha(line)
    }
  }
}

export class NotchBridge {
  private processo: NotchProcess | null = null
  private estadoAtual: BridgeState = 'desligada'
  private quedas = 0
  private ligadoEm = 0
  private cancelaEspera: (() => void) | null = null
  private ultimas = new Map<
    'estado' | 'pedidos' | 'execucoes' | 'braco' | 'telas' | 'reuniao' | 'convite',
    NotchInput
  >()
  private falando: number | null = null
  private pedidos = new Map<string, NotchRequest>()
  private decidindo = new Set<string>()
  private readonly agora: () => number
  private readonly espera: (ms: number, fn: () => void) => () => void

  constructor(private readonly deps: BridgeDeps) {
    this.agora = deps.agora ?? Date.now
    this.espera =
      deps.espera ??
      ((ms, fn) => {
        const t = setTimeout(fn, ms)
        return () => clearTimeout(t)
      })
  }

  get estado(): BridgeState {
    return this.estadoAtual
  }

  enable() {
    this.quedas = 0
    this.cancelaEspera?.()
    this.cancelaEspera = null
    if (this.processo) return
    this.start()
  }

  disable() {
    this.cancelaEspera?.()
    this.cancelaEspera = null
    this.estadoAtual = 'desligada'
    const p = this.processo
    this.processo = null
    if (p) {
      try {
        p.write(writeNotch({ v: 1, tipo: 'encerrar' }))
      } catch {}
      p.encerra()
    }
  }

  send(m: NotchInput) {
    if (m.tipo === 'pedidos') {
      this.pedidos = new Map(m.lista.map((p) => [p.id, p]))
      for (const id of this.decidindo) if (!this.pedidos.has(id)) this.decidindo.delete(id)
    }
    if (
      m.tipo === 'estado' ||
      m.tipo === 'pedidos' ||
      m.tipo === 'execucoes' ||
      m.tipo === 'braco' ||
      m.tipo === 'telas' ||
      m.tipo === 'reuniao' ||
      m.tipo === 'convite'
    )
      this.ultimas.set(m.tipo, m)
    if (m.tipo === 'fala' && m.n === this.falando && m.estado !== 'enviando') this.falando = null
    if (m.tipo === 'encerrar') return this.disable()
    if (this.estadoAtual !== 'pronta') return
    this.write(m)
  }

  result(id: string, result: NotchDecisionResult) {
    if (!this.decidindo.delete(id)) return
    if (this.estadoAtual === 'pronta') this.write({ v: 1, tipo: 'decisao', id, resultado: result })
  }

  private write(m: NotchInput) {
    try {
      this.processo?.write(writeNotch(m))
    } catch {}
  }

  private start() {
    this.estadoAtual = 'ligando'
    this.ligadoEm = this.agora()
    let p: NotchProcess
    try {
      p = this.deps.inicia()
    } catch (error) {
      this.deps.registra(tr('notch.log.helperNoOpen', { erro: (error as Error).message }))
      this.processo = null
      this.fell()
      return
    }
    this.processo = p
    const reader = new LineReader(
      (line) => this.receive(line),
      () => this.deps.registra(tr('notch.log.longLine')),
    )
    p.onRead((piece) => {
      if (this.processo === p) reader.push(piece)
    })
    p.onExit(() => {
      if (this.processo !== p) return
      this.processo = null
      this.fell()
    })
  }

  private fell() {
    if (this.estadoAtual === 'desligada' || this.estadoAtual === 'desistiu') return
    if (this.agora() - this.ligadoEm >= STANDING_MS) this.quedas = 0
    if (this.quedas >= RECONNECT_MAX) {
      this.estadoAtual = 'desistiu'
      this.deps.registra(tr('notch.log.helperDownAgain'))
      return
    }
    const ms = RECONNECT_WAITS_MS[this.quedas] ?? 4000
    this.quedas++
    this.estadoAtual = 'esperando'
    this.deps.registra(tr('notch.log.helperDown', { quedas: this.quedas, max: RECONNECT_MAX }))
    this.cancelaEspera = this.espera(ms, () => {
      this.cancelaEspera = null
      if (this.estadoAtual === 'esperando') this.start()
    })
  }

  private receive(line: string) {
    const r = readNotchOutput(line)
    if (!r.ok) {
      this.deps.registra(
        r.motivo === 'versao_desconhecida'
          ? tr('notch.log.unknownVersion', { recebida: r.recebida ?? '?' })
          : tr('notch.log.badMessage', { motivo: r.motivo }),
      )
      return
    }
    const m = r.mensagem
    switch (m.tipo) {
      case 'pronto':
        if (!m.versoes.includes(NOTCH_VERSION)) {
          this.deps.registra(tr('notch.log.noVersion', { versao: NOTCH_VERSION }))
          this.disable()
          return
        }
        this.estadoAtual = 'pronta'
        this.falando = null
        for (const u of this.ultimas.values()) this.write(u)
        return
      case 'erro':
        this.deps.registra(
          m.motivo === 'versao_desconhecida'
            ? tr('notch.log.refusedVersion', { recebida: m.recebida ?? '?' })
            : tr('notch.log.refusedMessage', { motivo: m.motivo }),
        )
        return
      case 'gravar':
      case 'terminar':
      case 'abrirReuniao':
      case 'dispensar':
      case 'ignorar':
      case 'microfone':
        this.deps.aoReuniao?.(m)
        return
      case 'abrir':
        if (m.id !== null && !this.pedidos.has(m.id)) return this.ignore(m.tipo)
        this.deps.aoAgir({ tipo: 'abrir', id: m.id })
        return
      case 'esconder':
        this.deps.aoAgir({ tipo: 'esconder' })
        return
      case 'responder': {
        const request = this.pedidos.get(m.id)
        if (!request) return this.ignore(m.tipo)
        if (request.tipo !== 'pergunta' || m.opcao >= (request.opcoes?.length ?? 0))
          return this.ignore(m.tipo)
        if (this.decidindo.has(m.id)) {
          this.deps.registra(tr('notch.log.replyBusy'))
          return
        }
        this.decidindo.add(m.id)
        this.deps.aoAgir({ tipo: 'responder', id: m.id, opcao: m.opcao })
        return
      }
      case 'falar':
        if (this.falando !== null) {
          this.deps.registra(tr('notch.log.speakBusy'))
          return
        }
        this.falando = m.n
        this.deps.aoAgir({ tipo: 'falar', n: m.n, texto: m.texto })
        return
      case 'permitir':
      case 'recusar': {
        const request = this.pedidos.get(m.id)
        if (!request) return this.ignore(m.tipo)
        if (m.versao !== request.versao) {
          this.deps.registra(tr('notch.log.staleRequest', { tipo: m.tipo }))
          const current = this.ultimas.get('pedidos')
          if (current) this.write(current)
          return
        }
        if ((request.tipo ?? 'aprovacao') !== 'aprovacao')
          return this.deps.aoAgir({ tipo: 'abrir', id: m.id })
        if (m.tipo === 'permitir' && request.risco === 'alto')
          return this.deps.aoAgir({ tipo: 'abrir', id: m.id })
        if (request.versao === ABSENT_VERSION) return this.deps.aoAgir({ tipo: 'abrir', id: m.id })
        if (this.decidindo.has(m.id)) {
          this.deps.registra(tr('notch.log.decisionBusy', { tipo: m.tipo }))
          return
        }
        this.decidindo.add(m.id)
        this.deps.aoAgir({ tipo: m.tipo, id: m.id, versao: m.versao })
        return
      }
    }
  }

  private ignore(type: string) {
    this.deps.registra(tr('notch.log.notInNotch', { tipo: type }))
  }
}

export interface DecisionDeps {
  decide: (id: string, decision: 'approved' | 'declined', version: string) => Promise<NotchDecisionResult>
  responde: (id: string, option: number) => Promise<NotchDecisionResult>
  fala: (n: number, text: string) => Promise<void>
  resultado: (id: string, result: NotchDecisionResult) => void
  recarrega: () => Promise<void>
  abre: (id: string | null) => void
  esconde?: () => void
  registra: (text: string) => void
}

export async function takesNotchAction(
  action: NotchAction,
  deps: DecisionDeps,
): Promise<NotchDecisionResult | null> {
  if (action.tipo === 'abrir') {
    deps.abre(action.id)
    return null
  }
  if (action.tipo === 'esconder') {
    deps.esconde?.()
    return null
  }
  if (action.tipo === 'falar') {
    try {
      await deps.fala(action.n, action.texto)
    } catch {
      deps.registra(tr('notch.log.speakFailed'))
    }
    return null
  }
  let r: NotchDecisionResult
  try {
    r =
      action.tipo === 'responder'
        ? await deps.responde(action.id, action.opcao)
        : await deps.decide(action.id, action.tipo === 'permitir' ? 'approved' : 'declined', action.versao)
  } catch {
    r = 'erro'
  }
  deps.resultado(action.id, r)
  if (r === 'mudou') deps.registra(tr('notch.log.requestChanged'))
  if (r === 'erro') {
    deps.registra(tr('notch.log.decisionRefused'))
    deps.abre(action.id)
  }
  try {
    await deps.recarrega()
  } catch {
    deps.registra(tr('notch.log.reloadFailed'))
  }
  return r
}

export function helperProcess(path: string): NotchProcess {
  const child = spawn(path, [], { stdio: ['pipe', 'pipe', 'ignore'], env: {}, shell: false })
  let left = false
  let onExit: () => void = () => {}
  const exit = () => {
    if (left) return
    left = true
    onExit()
  }
  child.on('error', exit)
  child.on('exit', exit)
  child.stdin.on('error', () => {})
  child.stdout.setEncoding('utf8')
  return {
    write: (text) => {
      if (!left && child.stdin.writable) child.stdin.write(text)
    },
    onRead: (fn) => {
      child.stdout.on('data', fn)
    },
    onExit: (fn) => {
      onExit = fn
      if (left) fn()
    },
    encerra: () => {
      child.stdin.end()
      child.kill()
    },
  }
}

export function enabledNotch(o: {
  plataforma: string
  temAjudante: boolean
  escolha: boolean | null
  temNotch: boolean
}): boolean {
  if (!o.temAjudante) return false
  if (o.plataforma === 'darwin') return o.escolha ?? true
  if (o.plataforma === 'win32') return o.escolha ?? true
  return false
}

export async function questionHasNotch(
  path: string,
  exec: (
    path: string,
    args: string[],
    options: { timeout: number; env: Record<string, string> },
  ) => Promise<string> = (c, a, o) =>
    new Promise((ok, failure) =>
      execFile(c, a, { ...o, encoding: 'utf8' }, (error, output) => (error ? failure(error) : ok(output))),
    ),
): Promise<boolean> {
  try {
    return (await exec(path, ['--tem-notch'], { timeout: 3000, env: {} })).trim() === '1'
  } catch {
    return false
  }
}

export function createNotchBridge(
  path: string,
  deps: Omit<BridgeDeps, 'inicia'>,
  platform: string = process.platform,
  window?: () => NotchProcess,
): NotchBridge | null {
  if (platform === 'darwin') return new NotchBridge({ ...deps, inicia: () => helperProcess(path) })
  if (platform === 'win32' && window) return new NotchBridge({ ...deps, inicia: window })
  return null
}
