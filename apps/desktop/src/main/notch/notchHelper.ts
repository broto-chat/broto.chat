import {
  NOTCH_LIMITS,
  NOTCH_VERSION,
  type NotchAgent,
  type NotchArm,
  type NotchDecisionResult,
  type NotchInput,
  type NotchInvite,
  type NotchMeeting,
  type NotchOutput,
  type NotchReaction,
  type NotchRequest,
  type NotchRun,
  type NotchSpeechState,
  readNotchInput,
  type WorkspaceLanguage,
  writeNotch,
} from '@broto/types'

export type SeenNotch = 'recolhido' | 'aviso' | 'aberto'
export type NotchTab = 'pede' | 'conversa' | 'reuniao'

export const FLOATING_MEASURES = {
  janela: { w: 900, h: 320 },
  topo: 10,
  recolhido: { w: 150, h: 32 },
  aviso: { w: 440, h: 58 },
  aberto: { w: 660, h: 290 },
} as const

export const NOTICE_DURATION_MS = 3000
export const CLOSE_ALONE_MS = 15_000
export const OUTPUT_WAIT_MS = 600
export const INPUT_WAIT_MS = 300
export const COLLAPSED_BOARDS = 4

export type PageRequest =
  | { tipo: 'permitir' | 'recusar'; id: string }
  | { tipo: 'abrir'; id: string | null }
  | { tipo: 'responder'; id: string; opcao: number }
  | { tipo: 'fechar' }
  | { tipo: 'aba'; aba: NotchTab }
  | { tipo: 'foco'; sim: boolean }
  | { tipo: 'texto'; tem: boolean }
  | { tipo: 'abreNotch' }
  | { tipo: 'falar'; texto: string }
  | { tipo: 'mouse'; dentro: boolean }
  | { tipo: 'gravar'; id: string | null; entrar: boolean }
  | { tipo: 'terminar' }
  | { tipo: 'abrirReuniao' }
  | { tipo: 'esconder' }
  | { tipo: 'dispensar'; id: string }
  | { tipo: 'ignorar'; id: string }

const ID = /^[A-Za-z0-9_.:-]{1,128}$/

export function readPageRequest(x: unknown): PageRequest | null {
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return null
  const o = x as Record<string, unknown>
  const id = typeof o.id === 'string' && ID.test(o.id) ? o.id : undefined
  switch (o.tipo) {
    case 'permitir':
    case 'recusar':
      return id ? { tipo: o.tipo, id } : null
    case 'abrir':
      return o.id === null || o.id === undefined
        ? { tipo: 'abrir', id: null }
        : id
          ? { tipo: 'abrir', id }
          : null
    case 'responder':
      return id &&
        Number.isInteger(o.opcao) &&
        (o.opcao as number) >= 0 &&
        (o.opcao as number) < NOTCH_LIMITS.opcoes
        ? { tipo: 'responder', id, opcao: o.opcao as number }
        : null
    case 'fechar':
      return { tipo: 'fechar' }
    case 'aba':
      return o.aba === 'pede' || o.aba === 'conversa' || o.aba === 'reuniao'
        ? { tipo: 'aba', aba: o.aba }
        : null
    case 'gravar':
      return { tipo: 'gravar', id: id ?? null, entrar: o.entrar === true }
    case 'terminar':
      return { tipo: 'terminar' }
    case 'abrirReuniao':
      return { tipo: 'abrirReuniao' }
    case 'esconder':
      return { tipo: 'esconder' }
    case 'dispensar':
      return id ? { tipo: 'dispensar', id } : null
    case 'ignorar':
      return id ? { tipo: 'ignorar', id } : null
    case 'foco':
      return typeof o.sim === 'boolean' ? { tipo: 'foco', sim: o.sim } : null
    case 'texto':
      return typeof o.tem === 'boolean' ? { tipo: 'texto', tem: o.tem } : null
    case 'abreNotch':
      return { tipo: 'abreNotch' }
    case 'mouse':
      return typeof o.dentro === 'boolean' ? { tipo: 'mouse', dentro: o.dentro } : null
    case 'falar':
      return typeof o.texto === 'string' ? { tipo: 'falar', texto: o.texto } : null
    default:
      return null
  }
}

export interface AreaNotch {
  x: number
  y: number
  w: number
  h: number
}

export interface HelperDeps {
  saida: (line: string) => void
  muda: () => void
  telas?: (ids: number[] | null) => void
  espera?: (ms: number, fn: () => void) => () => void
}

export class NotchHelper {
  time: NotchAgent[] = []
  pedeVoce = 0
  pedidos: NotchRequest[] = []
  execucoes: NotchRun[] = []
  braco: NotchArm | null = null
  olhosSeguem = true
  escala = 1
  idioma: WorkspaceLanguage = 'en'
  nivelReacoes: 'todas' | 'poucas' | 'nenhuma' = 'todas'
  ultimaReacao: { agente: string; reacao: NotchReaction; texto: string } | null = null
  decidindo = new Set<string>()
  ultimoResultado: { id: string; resultado: NotchDecisionResult } | null = null
  aba: NotchTab = 'pede'
  conversa: { eu: boolean; texto: string }[] = []
  falando: number | null = null
  ultimaFalha: NotchSpeechState | null = null
  digitando = false
  temTexto = false
  telas: number[] | null = null
  reuniao: NotchMeeting | null = null
  convite: NotchInvite | null = null
  dono: string | null = null
  avisoAtivo = false
  aberto = false
  reduz = false
  encerrado = false

  private ultimoN = 0
  private avisoSeq = 0
  private fichaAberto = 0
  private readonly espera: (ms: number, fn: () => void) => () => void

  constructor(private readonly deps: HelperDeps) {
    this.espera =
      deps.espera ??
      ((ms, fn) => {
        const t = setTimeout(fn, ms)
        return () => clearTimeout(t)
      })
  }

  start() {
    this.deps.saida(writeNotch({ v: 1, tipo: 'pronto', versoes: [NOTCH_VERSION] }))
    this.change()
  }

  get vista(): SeenNotch {
    if (this.aberto) return 'aberto'
    return this.avisoAtivo || this.convite ? 'aviso' : 'recolhido'
  }

  get prendeAberto() {
    return this.aberto && this.digitando && this.temTexto
  }

  receive(line: string) {
    if (!line.trim()) return
    const r = readNotchInput(line)
    if (!r.ok) {
      const e: NotchOutput =
        r.recebida === undefined
          ? { v: 1, tipo: 'erro', motivo: r.motivo }
          : { v: 1, tipo: 'erro', motivo: r.motivo, recebida: r.recebida }
      this.deps.saida(writeNotch(e))
      return
    }
    this.apply(r.mensagem)
    this.change()
  }

  private apply(m: NotchInput) {
    switch (m.tipo) {
      case 'estado':
        this.time = m.time
        this.pedeVoce = m.pedeVoce
        return
      case 'pedidos':
        this.pedidos = m.lista
        for (const id of this.decidindo) if (!m.lista.some((p) => p.id === id)) this.decidindo.delete(id)
        return
      case 'execucoes':
        this.execucoes = m.lista
        return
      case 'decisao':
        if (!this.decidindo.delete(m.id)) return
        this.ultimoResultado = { id: m.id, resultado: m.resultado }
        return
      case 'reacao': {
        this.ultimaReacao = { agente: m.agente, reacao: m.reacao, texto: m.texto }
        this.avisoAtivo = true
        const seq = ++this.avisoSeq
        this.espera(NOTICE_DURATION_MS, () => {
          if (seq !== this.avisoSeq || !this.avisoAtivo) return
          this.avisoAtivo = false
          this.change()
        })
        return
      }
      case 'prefs':
        this.olhosSeguem = m.olhosSeguem
        this.nivelReacoes = m.reacoes
        this.escala = m.escala ?? 1
        this.idioma = m.idioma ?? 'en'
        this.change()
        return
      case 'braco': {
        const { v: _v, tipo: _t, ...b } = m
        this.braco = b
        return
      }
      case 'esquecer':
        this.conversa = []
        this.falando = null
        this.ultimaFalha = null
        return
      case 'fala':
        if (m.n !== this.falando) return
        if (m.estado === 'enviando') return
        if (m.estado === 'respondeu' && m.texto) this.note(false, m.texto)
        if (m.estado === 'recusada' || m.estado === 'erro') {
          if (this.conversa.at(-1)?.eu) this.conversa.pop()
          this.ultimaFalha = m.estado
        }
        this.falando = null
        return
      case 'telas':
        this.telas = m.ids
        this.deps.telas?.(m.ids)
        return
      case 'reuniao': {
        const comecou = !this.reuniao && m.reuniao
        this.reuniao = m.reuniao
        if (comecou) {
          this.convite = null
          this.aba = 'reuniao'
        } else if (!m.reuniao && this.aba === 'reuniao' && !this.convite) this.aba = 'pede'
        return
      }
      case 'convite':
        this.convite = this.reuniao ? null : m.convite
        if (this.convite) this.aba = 'reuniao'
        return
      case 'encerrar':
        this.encerrado = true
        this.conversa = []
        return
    }
  }

  private note(eu: boolean, text: string) {
    this.conversa.push({ eu, texto: text })
    if (this.conversa.length > 6) this.conversa.splice(0, this.conversa.length - 6)
  }

  age(p: PageRequest, who = 'principal') {
    switch (p.tipo) {
      case 'mouse':
        return this.mouse(p.dentro, who)
      case 'abreNotch': {
        const ficha = ++this.fichaAberto
        return this.doOpen(who, ficha)
      }
      case 'texto':
        if (p.tem === this.temTexto || (p.tem && !this.aberto)) return
        this.temTexto = p.tem
        return
      case 'fechar':
        this.fichaAberto++
        this.digitando = false
        this.changeOpen(false)
        return
      case 'aba':
        if (p.aba !== this.aba) {
          this.aba = p.aba
          this.change()
        }
        return
      case 'foco':
        if (p.sim === this.digitando || (p.sim && !this.aberto)) return
        this.digitando = p.sim
        this.change()
        return
      case 'falar':
        return this.speak(p.texto)
      case 'gravar': {
        if (this.reuniao) return
        if (p.id === null) return this.send({ v: 1, tipo: 'gravar', id: null, entrar: false })
        const c = this.convite
        if (c?.id !== p.id) return
        this.convite = null
        this.change()
        return this.send({ v: 1, tipo: 'gravar', id: p.id, entrar: p.entrar && c.link })
      }
      case 'terminar':
        if (this.reuniao?.estado !== 'gravando') return
        return this.send({ v: 1, tipo: 'terminar' })
      case 'abrirReuniao':
        if (!this.reuniao) return
        return this.send({ v: 1, tipo: 'abrirReuniao' })
      case 'esconder':
        return this.send({ v: 1, tipo: 'esconder' })
      case 'dispensar':
        if (this.convite?.id !== p.id) return
        this.convite = null
        this.change()
        return this.send({ v: 1, tipo: 'dispensar', id: p.id })
      case 'ignorar':
        if (this.convite?.id !== p.id || !this.convite.app) return
        this.convite = null
        this.change()
        return this.send({ v: 1, tipo: 'ignorar', id: p.id })
      case 'abrir':
        if (p.id !== null && !this.pedidos.some((x) => x.id === p.id)) return
        return this.send({ v: 1, tipo: 'abrir', id: p.id })
      case 'responder': {
        const x = this.pedidos.find((y) => y.id === p.id)
        if (x?.tipo !== 'pergunta' || p.opcao >= (x.opcoes?.length ?? 0) || this.decidindo.has(p.id)) return
        this.decidindo.add(p.id)
        this.change()
        return this.send({ v: 1, tipo: 'responder', id: p.id, opcao: p.opcao })
      }
      case 'permitir':
      case 'recusar': {
        const x = this.pedidos.find((y) => y.id === p.id)
        if (!x) return
        const type = x.tipo ?? 'aprovacao'
        if (type === 'pergunta') return
        if (type === 'abrir' || (p.tipo === 'permitir' && x.risco === 'alto'))
          return this.send({ v: 1, tipo: 'abrir', id: p.id })
        if (this.decidindo.has(p.id)) return
        this.decidindo.add(p.id)
        this.change()
        return this.send({ v: 1, tipo: p.tipo, id: p.id, versao: x.versao })
      }
    }
  }

  private speak(text: string) {
    const t = text.trim()
    let withoutControl = true
    for (let i = 0; i < t.length; i++) {
      const c = t.charCodeAt(i)
      if (c < 0x20 || c === 0x7f) withoutControl = false
    }
    if (this.falando !== null || !this.braco || !t || t.length > NOTCH_LIMITS.falar || !withoutControl) return
    this.ultimoN = this.ultimoN >= NOTCH_LIMITS.n ? 1 : this.ultimoN + 1
    this.falando = this.ultimoN
    this.ultimaFalha = null
    this.temTexto = false
    this.note(true, t)
    this.aba = 'conversa'
    this.change()
    this.send({ v: 1, tipo: 'falar', n: this.ultimoN, texto: t })
  }

  mouse(inside: boolean, who = 'principal') {
    const ficha = ++this.fichaAberto
    if (inside)
      this.espera(INPUT_WAIT_MS, () => {
        if (ficha === this.fichaAberto) this.doOpen(who, ficha)
      })
    else this.collapseIfFree(ficha, OUTPUT_WAIT_MS)
  }

  private doOpen(who: string, ficha: number) {
    const screenChanged = this.dono !== who
    this.dono = who
    if (this.aberto && screenChanged) this.change()
    this.changeOpen(true)
    this.collapseIfFree(ficha, CLOSE_ALONE_MS)
  }

  private collapseIfFree(ficha: number, ms: number) {
    this.espera(ms, () => {
      if (ficha !== this.fichaAberto) return
      if (this.prendeAberto) return this.collapseIfFree(ficha, ms)
      this.changeOpen(false)
    })
  }

  private changeOpen(a: boolean) {
    if (a === this.aberto) return
    this.aberto = a
    if (!a) {
      this.digitando = false
      this.temTexto = false
    }
    this.change()
  }

  changeReduce(r: boolean) {
    if (r === this.reduz) return
    this.reduz = r
    this.change()
  }

  canDecide(id: string) {
    return this.pedidos.some((p) => p.id === id) && !this.decidindo.has(id)
  }

  seenOf(who: string): SeenNotch {
    const v = this.vista
    if (v !== 'aberto' || who === this.dono) return v
    return this.avisoAtivo || this.convite ? 'aviso' : 'recolhido'
  }

  area(who = this.dono ?? 'principal'): AreaNotch {
    const M = FLOATING_MEASURES
    const seen = this.seenOf(who)
    const t =
      seen === 'aberto'
        ? { w: Math.round(M.aberto.w * this.escala), h: M.aberto.h }
        : seen === 'aviso'
          ? M.aviso
          : M.recolhido
    return { x: Math.round((M.janela.w - t.w) / 2), y: M.topo, w: t.w, h: t.h }
  }

  scene(who = this.dono ?? 'principal'): Record<string, unknown> {
    const seen = this.seenOf(who)
    const c: Record<string, unknown> = {
      vista: seen,
      movimento: this.reduz
        ? { tipo: 'parado' }
        : seen === 'recolhido'
          ? { tipo: 'quadros', fps: COLLAPSED_BOARDS }
          : { tipo: 'cheio' },
      reduz: this.reduz,
      pedeVoce: this.pedeVoce,
      idioma: this.idioma,
      prefs: { olhosSeguem: this.olhosSeguem, reacoes: this.nivelReacoes },
      time: this.time,
      pedidos: this.pedidos.map((p) => ({
        id: p.id,
        agente: p.agente,
        texto: p.texto,
        risco: p.risco,
        tipo: p.tipo ?? 'aprovacao',
        ...(p.opcoes ? { opcoes: p.opcoes } : {}),
        ...(p.cor ? { cor: p.cor } : {}),
        ...(p.chapeu ? { chapeu: p.chapeu } : {}),
        podePermitir: p.risco !== 'alto' && (p.tipo ?? 'aprovacao') === 'aprovacao',
        podeDecidir: this.canDecide(p.id),
      })),
      execucoes: this.execucoes,
      aba: this.aba,
      conversa: this.conversa,
      falando: this.falando !== null,
    }
    if (this.avisoAtivo && seen !== 'recolhido' && this.ultimaReacao) c.aviso = this.ultimaReacao
    if (this.braco) c.braco = this.braco
    if (this.ultimaFalha) c.falha = this.ultimaFalha
    if (this.ultimoResultado) c.resultado = this.ultimoResultado
    if (this.reuniao) c.reuniao = this.reuniao
    if (this.convite) c.convite = this.convite
    return c
  }

  private send(m: NotchOutput) {
    this.deps.saida(writeNotch(m))
  }

  geo(who = this.dono ?? 'principal'): Record<string, unknown> {
    return {
      area: this.area(who),
      ilha: { w: FLOATING_MEASURES.recolhido.w, h: FLOATING_MEASURES.recolhido.h },
      temNotch: false,
      solta: true,
    }
  }

  keyboard(who: string) {
    return this.digitando && this.aberto && who === this.dono
  }

  private change() {
    this.deps.muda()
  }
}
