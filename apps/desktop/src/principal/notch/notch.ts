import { execFile, spawn } from 'node:child_process'
import {
  type EntradaNotch,
  escreveNotch,
  LINHA_MAX_NOTCH,
  leSaidaNotch,
  type PedidoNotch,
  type ResultadoDecisaoNotch,
  type SaidaNotch,
  VERSAO_NOTCH,
} from '@broto/tipos'
import { tr } from '../i18n'
import { VERSAO_AUSENTE } from './notchServidor'

export const RELIGA_MAX = 3
export const RELIGA_ESPERAS_MS = [1000, 2000, 4000] as const
export const DE_PE_MS = 60_000

export type AcaoNotch =
  | { tipo: 'permitir' | 'recusar'; id: string; versao: string }
  | { tipo: 'responder'; id: string; opcao: number }
  | { tipo: 'falar'; n: number; texto: string }
  | { tipo: 'abrir'; id: string | null }
  | { tipo: 'esconder' }

export type EstadoPonte = 'desligada' | 'ligando' | 'pronta' | 'esperando' | 'desistiu'

export interface ProcessoNotch {
  escreve(texto: string): void
  aoLer(fn: (pedaco: string) => void): void
  aoSair(fn: () => void): void
  encerra(): void
}

export interface DepsPonte {
  inicia: () => ProcessoNotch
  registra: (texto: string) => void
  aoAgir: (acao: AcaoNotch) => void
  aoReuniao?: (m: SaidaNotch) => void
  agora?: () => number
  espera?: (ms: number, fn: () => void) => () => void
}

export class LeitorDeLinhas {
  private resto = ''
  private descartando = false

  constructor(
    private readonly aoLinha: (linha: string) => void,
    private readonly aoLonga: () => void,
    private readonly max = LINHA_MAX_NOTCH,
  ) {}

  empurra(pedaco: string) {
    let texto = pedaco
    for (;;) {
      const fim = texto.indexOf('\n')
      if (fim === -1) {
        if (this.descartando) return
        this.resto += texto
        if (this.resto.length > this.max) {
          this.resto = ''
          this.descartando = true
          this.aoLonga()
        }
        return
      }
      const parte = texto.slice(0, fim)
      texto = texto.slice(fim + 1)
      if (this.descartando) {
        this.descartando = false
        continue
      }
      const linha = (this.resto + parte).replace(/\r$/, '')
      this.resto = ''
      if (linha.length > this.max) {
        this.aoLonga()
        continue
      }
      if (linha.trim()) this.aoLinha(linha)
    }
  }
}

export class PonteNotch {
  private processo: ProcessoNotch | null = null
  private estadoAtual: EstadoPonte = 'desligada'
  private quedas = 0
  private ligadoEm = 0
  private cancelaEspera: (() => void) | null = null
  private ultimas = new Map<
    'estado' | 'pedidos' | 'execucoes' | 'braco' | 'telas' | 'reuniao' | 'convite',
    EntradaNotch
  >()
  private falando: number | null = null
  private pedidos = new Map<string, PedidoNotch>()
  private decidindo = new Set<string>()
  private readonly agora: () => number
  private readonly espera: (ms: number, fn: () => void) => () => void

  constructor(private readonly deps: DepsPonte) {
    this.agora = deps.agora ?? Date.now
    this.espera =
      deps.espera ??
      ((ms, fn) => {
        const t = setTimeout(fn, ms)
        return () => clearTimeout(t)
      })
  }

  get estado(): EstadoPonte {
    return this.estadoAtual
  }

  liga() {
    this.quedas = 0
    this.cancelaEspera?.()
    this.cancelaEspera = null
    if (this.processo) return
    this.inicia()
  }

  desliga() {
    this.cancelaEspera?.()
    this.cancelaEspera = null
    this.estadoAtual = 'desligada'
    const p = this.processo
    this.processo = null
    if (p) {
      try {
        p.escreve(escreveNotch({ v: 1, tipo: 'encerrar' }))
      } catch {}
      p.encerra()
    }
  }

  envia(m: EntradaNotch) {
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
    if (m.tipo === 'encerrar') return this.desliga()
    if (this.estadoAtual !== 'pronta') return
    this.escreve(m)
  }

  resultado(id: string, resultado: ResultadoDecisaoNotch) {
    if (!this.decidindo.delete(id)) return
    if (this.estadoAtual === 'pronta') this.escreve({ v: 1, tipo: 'decisao', id, resultado })
  }

  private escreve(m: EntradaNotch) {
    try {
      this.processo?.escreve(escreveNotch(m))
    } catch {}
  }

  private inicia() {
    this.estadoAtual = 'ligando'
    this.ligadoEm = this.agora()
    let p: ProcessoNotch
    try {
      p = this.deps.inicia()
    } catch (erro) {
      this.deps.registra(tr('notch.log.helperNoOpen', { erro: (erro as Error).message }))
      this.processo = null
      this.caiu()
      return
    }
    this.processo = p
    const leitor = new LeitorDeLinhas(
      (linha) => this.recebe(linha),
      () => this.deps.registra(tr('notch.log.longLine')),
    )
    p.aoLer((pedaco) => {
      if (this.processo === p) leitor.empurra(pedaco)
    })
    p.aoSair(() => {
      if (this.processo !== p) return
      this.processo = null
      this.caiu()
    })
  }

  private caiu() {
    if (this.estadoAtual === 'desligada' || this.estadoAtual === 'desistiu') return
    if (this.agora() - this.ligadoEm >= DE_PE_MS) this.quedas = 0
    if (this.quedas >= RELIGA_MAX) {
      this.estadoAtual = 'desistiu'
      this.deps.registra(tr('notch.log.helperDownAgain'))
      return
    }
    const ms = RELIGA_ESPERAS_MS[this.quedas] ?? 4000
    this.quedas++
    this.estadoAtual = 'esperando'
    this.deps.registra(tr('notch.log.helperDown', { quedas: this.quedas, max: RELIGA_MAX }))
    this.cancelaEspera = this.espera(ms, () => {
      this.cancelaEspera = null
      if (this.estadoAtual === 'esperando') this.inicia()
    })
  }

  private recebe(linha: string) {
    const r = leSaidaNotch(linha)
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
        if (!m.versoes.includes(VERSAO_NOTCH)) {
          this.deps.registra(tr('notch.log.noVersion', { versao: VERSAO_NOTCH }))
          this.desliga()
          return
        }
        this.estadoAtual = 'pronta'
        this.falando = null
        for (const u of this.ultimas.values()) this.escreve(u)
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
        if (m.id !== null && !this.pedidos.has(m.id)) return this.ignora(m.tipo)
        this.deps.aoAgir({ tipo: 'abrir', id: m.id })
        return
      case 'esconder':
        this.deps.aoAgir({ tipo: 'esconder' })
        return
      case 'responder': {
        const pedido = this.pedidos.get(m.id)
        if (!pedido) return this.ignora(m.tipo)
        if (pedido.tipo !== 'pergunta' || m.opcao >= (pedido.opcoes?.length ?? 0)) return this.ignora(m.tipo)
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
        const pedido = this.pedidos.get(m.id)
        if (!pedido) return this.ignora(m.tipo)
        if (m.versao !== pedido.versao) {
          this.deps.registra(tr('notch.log.staleRequest', { tipo: m.tipo }))
          const atual = this.ultimas.get('pedidos')
          if (atual) this.escreve(atual)
          return
        }
        if ((pedido.tipo ?? 'aprovacao') !== 'aprovacao') return this.deps.aoAgir({ tipo: 'abrir', id: m.id })
        if (m.tipo === 'permitir' && pedido.risco === 'alto')
          return this.deps.aoAgir({ tipo: 'abrir', id: m.id })
        if (pedido.versao === VERSAO_AUSENTE) return this.deps.aoAgir({ tipo: 'abrir', id: m.id })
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

  private ignora(tipo: string) {
    this.deps.registra(tr('notch.log.notInNotch', { tipo }))
  }
}

export interface DepsDecisao {
  decide: (id: string, decisao: 'approved' | 'declined', versao: string) => Promise<ResultadoDecisaoNotch>
  responde: (id: string, opcao: number) => Promise<ResultadoDecisaoNotch>
  fala: (n: number, texto: string) => Promise<void>
  resultado: (id: string, resultado: ResultadoDecisaoNotch) => void
  recarrega: () => Promise<void>
  abre: (id: string | null) => void
  esconde?: () => void
  registra: (texto: string) => void
}

export async function levaAcaoDoNotch(
  acao: AcaoNotch,
  deps: DepsDecisao,
): Promise<ResultadoDecisaoNotch | null> {
  if (acao.tipo === 'abrir') {
    deps.abre(acao.id)
    return null
  }
  if (acao.tipo === 'esconder') {
    deps.esconde?.()
    return null
  }
  if (acao.tipo === 'falar') {
    try {
      await deps.fala(acao.n, acao.texto)
    } catch {
      deps.registra(tr('notch.log.speakFailed'))
    }
    return null
  }
  let r: ResultadoDecisaoNotch
  try {
    r =
      acao.tipo === 'responder'
        ? await deps.responde(acao.id, acao.opcao)
        : await deps.decide(acao.id, acao.tipo === 'permitir' ? 'approved' : 'declined', acao.versao)
  } catch {
    r = 'erro'
  }
  deps.resultado(acao.id, r)
  if (r === 'mudou') deps.registra(tr('notch.log.requestChanged'))
  if (r === 'erro') {
    deps.registra(tr('notch.log.decisionRefused'))
    deps.abre(acao.id)
  }
  try {
    await deps.recarrega()
  } catch {
    deps.registra(tr('notch.log.reloadFailed'))
  }
  return r
}

export function processoDoAjudante(caminho: string): ProcessoNotch {
  const filho = spawn(caminho, [], { stdio: ['pipe', 'pipe', 'ignore'], env: {}, shell: false })
  let saiu = false
  let aoSair: () => void = () => {}
  const sai = () => {
    if (saiu) return
    saiu = true
    aoSair()
  }
  filho.on('error', sai)
  filho.on('exit', sai)
  filho.stdin.on('error', () => {})
  filho.stdout.setEncoding('utf8')
  return {
    escreve: (texto) => {
      if (!saiu && filho.stdin.writable) filho.stdin.write(texto)
    },
    aoLer: (fn) => {
      filho.stdout.on('data', fn)
    },
    aoSair: (fn) => {
      aoSair = fn
      if (saiu) fn()
    },
    encerra: () => {
      filho.stdin.end()
      filho.kill()
    },
  }
}

export function notchLigado(o: {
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

export async function perguntaTemNotch(
  caminho: string,
  roda: (
    caminho: string,
    args: string[],
    opcoes: { timeout: number; env: Record<string, string> },
  ) => Promise<string> = (c, a, o) =>
    new Promise((ok, falha) =>
      execFile(c, a, { ...o, encoding: 'utf8' }, (erro, saida) => (erro ? falha(erro) : ok(saida))),
    ),
): Promise<boolean> {
  try {
    return (await roda(caminho, ['--tem-notch'], { timeout: 3000, env: {} })).trim() === '1'
  } catch {
    return false
  }
}

export function criaPonteNotch(
  caminho: string,
  deps: Omit<DepsPonte, 'inicia'>,
  plataforma: string = process.platform,
  janela?: () => ProcessoNotch,
): PonteNotch | null {
  if (plataforma === 'darwin') return new PonteNotch({ ...deps, inicia: () => processoDoAjudante(caminho) })
  if (plataforma === 'win32' && janela) return new PonteNotch({ ...deps, inicia: janela })
  return null
}
