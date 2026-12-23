import {
  type AppNoMicrofone,
  type ConviteNotch,
  type EntradaNotch,
  type EventoAgenda,
  escreveNotch,
  LIMITES_NOTCH,
  leEntradaNotch,
  type ReuniaoNotch,
  type SaidaNotch,
} from '@broto/tipos'
import { localeAtual, tr } from '../i18n'

export type AcaoNaPagina =
  | { tipo: 'gravar'; eventoId?: string; titulo?: string }
  | { tipo: 'terminar' }
  | { tipo: 'abrir' }

export interface EstadoDaPagina {
  reuniao: ReuniaoNotch | null
  microfone: boolean
  pronta?: string
}

export interface DepsReuniaoNotch {
  envia: (m: EntradaNotch) => void
  pagina: (a: AcaoNaPagina) => void
  abreLink: (url: string) => void
  abreJanela: () => void
  registra: (texto: string) => void
  ignorados?: () => string[]
  ignora?: (app: AppNoMicrofone) => void
  agora?: () => number
  espera?: (ms: number, fn: () => void) => () => void
}

export const CHAMADA_APOS_MS = 15_000
export const SILENCIO_CHAMADA_MS = 10 * 60_000
export const FIM_APOS_MS = 5000
export const PARA_SOZINHO_MS = 30_000
const EVENTO_PERTO_MS = 15 * 60_000

export const NAO_SAO_CHAMADA = [
  'com.apple.siri',
  'corespeechd',
  'com.apple.voicememos',
  'com.apple.garageband',
  'superwhisper',
  'wispr',
  'macwhisper',
  'voiceink',
  'whisper',
  'loom',
  'obs',
  'cleanshot',
  'screen studio',
  'screenstudio',
  'com.microsoft.vscode',
  'com.openai.chat',
  'com.anthropic.claude',
  'raycast',
  'audacity',
]
const naoEChamada = (a: AppNoMicrofone) => {
  const x = `${a.id} ${a.nome}`.toLowerCase()
  return NAO_SAO_CHAMADA.some((p) => x.includes(p))
}
export const CONVITE_ATE_DEPOIS_MS = 10 * 60_000

const ID = /^[A-Za-z0-9_.:-]{1,128}$/

const curto = (t: string, max: number) => {
  let s = ''
  for (const c of t.replace(/\s+/g, ' ').trim()) {
    const n = c.charCodeAt(0)
    if (n >= 0x20 && n !== 0x7f) s += c
  }
  return s.length > max ? `${s.slice(0, max - 1)}…` : s
}

const hora = (t: number) =>
  new Date(t).toLocaleTimeString(localeAtual(), { hour: '2-digit', minute: '2-digit' })

export class ReuniaoNoNotch {
  private convite: { c: ConviteNotch; evento: EventoAgenda | null } | null = null
  private gravando = false
  private microfoneDaPagina = false
  private microfoneEmUso = false
  private appsNoMic: AppNoMicrofone[] = []
  private sabeApps = false
  private silencioAte = 0
  private readonly silencioDoApp = new Map<string, number>()
  private appDoConvite: AppNoMicrofone | null = null
  private appsDaGravacao = new Set<string>()
  private naoPerguntaFim = false
  private cancelaFim: (() => void) | null = null
  private cancelaParada: (() => void) | null = null
  private readonly eventos = new Map<string, EventoAgenda>()
  private readonly dispensados = new Set<string>()
  private cancelaChamada: (() => void) | null = null
  private cancelaConvite: (() => void) | null = null
  private readonly agora: () => number
  private readonly espera: (ms: number, fn: () => void) => () => void

  constructor(private readonly d: DepsReuniaoNotch) {
    this.agora = d.agora ?? Date.now
    this.espera =
      d.espera ??
      ((ms, fn) => {
        const t = setTimeout(fn, ms)
        return () => clearTimeout(t)
      })
  }

  get gravandoAgora() {
    return this.gravando
  }

  estadoDaPagina(e: EstadoDaPagina) {
    const r = e.reuniao
      ? {
          ...e.reuniao,
          titulo: curto(e.reuniao.titulo, LIMITES_NOTCH.nome) || tr('meeting.title'),
          falas: e.reuniao.falas
            .slice(-LIMITES_NOTCH.falasReuniao)
            .map((f) => ({ eu: f.eu, texto: curto(f.texto, LIMITES_NOTCH.texto) }))
            .filter((f) => f.texto),
        }
      : null
    const m: EntradaNotch = { v: 1, tipo: 'reuniao', reuniao: r }
    if (!leEntradaNotch(escreveNotch(m).trim()).ok) {
      this.d.registra(tr('notch.log.meetingFormat'))
      return
    }
    this.microfoneDaPagina = e.microfone
    const comecou = !this.gravando && r !== null
    const parou = this.gravando && r === null
    this.gravando = r !== null
    if (comecou) {
      this.tiraConvite()
      this.appsDaGravacao = new Set(this.appsNoMic.map((a) => a.id))
      this.naoPerguntaFim = false
    }
    if (parou) {
      this.appsDaGravacao.clear()
      this.cancelaFim?.()
      this.cancelaFim = null
      this.cancelaParada?.()
      this.cancelaParada = null
      if (this.convite?.c.motivo === 'fim') this.tiraConvite()
    }
    this.d.envia(m)
    if (e.pronta)
      this.d.envia({
        v: 1,
        tipo: 'reacao',
        agente: 'broto',
        reacao: 'entrega',
        texto: curto(`Notas prontas: ${e.pronta}`, LIMITES_NOTCH.texto),
      })
  }

  eventoComecando(e: EventoAgenda) {
    this.eventos.set(`${e.id}:${e.inicio}`, e)
    for (const [k, ev] of this.eventos) if (ev.fim < this.agora() - EVENTO_PERTO_MS) this.eventos.delete(k)
    if (this.gravando || this.dispensados.has(`${e.id}:${e.inicio}`)) return
    const id = ID.test(e.id) ? e.id : `evt-${Math.abs(hash(e.id))}`
    const pessoas =
      e.participantes.length > 1 ? ` · ${tr('meeting.people', { n: e.participantes.length })}` : ''
    this.poeConvite(
      {
        id,
        motivo: 'agenda',
        titulo: curto(e.titulo, LIMITES_NOTCH.nome) || tr('meeting.title'),
        detalhe: curto(
          `${e.inicio > this.agora() ? tr('meeting.startsAt', { hora: hora(e.inicio) }) : tr('meeting.started')}${pessoas}`,
          LIMITES_NOTCH.nome,
        ),
        link: Boolean(e.link),
      },
      e,
      Math.max(0, e.inicio + CONVITE_ATE_DEPOIS_MS - this.agora()),
    )
  }

  saida(m: SaidaNotch) {
    switch (m.tipo) {
      case 'gravar': {
        if (this.gravando) return
        const c = this.convite
        if (m.id !== null && c?.c.id !== m.id) return this.d.registra(tr('notch.log.inviteNotInNotch'))
        const evento = m.id !== null ? (c?.evento ?? null) : null
        this.tiraConvite()
        if (m.entrar && evento?.link) this.d.abreLink(evento.link)
        this.d.pagina(
          evento ? { tipo: 'gravar', eventoId: evento.id, titulo: evento.titulo } : { tipo: 'gravar' },
        )
        return
      }
      case 'terminar':
        if (this.gravando) this.d.pagina({ tipo: 'terminar' })
        return
      case 'abrirReuniao':
        this.d.abreJanela()
        this.d.pagina({ tipo: 'abrir' })
        return
      case 'dispensar': {
        const c = this.convite
        if (c?.c.id !== m.id) return
        this.dispensados.add(c.evento ? `${c.evento.id}:${c.evento.inicio}` : m.id)
        if (c.c.motivo === 'chamada') this.silencioAte = this.agora() + SILENCIO_CHAMADA_MS
        if (c.c.motivo === 'fim') {
          this.naoPerguntaFim = true
          this.cancelaParada?.()
          this.cancelaParada = null
        }
        this.tiraConvite()
        return
      }
      case 'ignorar': {
        const app = this.appDoConvite
        if (this.convite?.c.id !== m.id || !app) return
        this.d.ignora?.(app)
        this.d.registra(tr('notch.log.mute', { nome: app.nome }))
        this.tiraConvite()
        return
      }
      case 'microfone':
        return this.microfone(m.emUso, m.apps)
    }
  }

  private microfone(emUso: boolean, apps?: AppNoMicrofone[]) {
    this.microfoneEmUso = emUso
    if (apps !== undefined) this.sabeApps = true
    const ignorados = new Set(this.d.ignorados?.() ?? [])
    this.appsNoMic = emUso ? (apps ?? []).filter((a) => !ignorados.has(a.id) && !naoEChamada(a)) : []
    if (this.gravando) return this.confereFim()
    this.cancelaChamada?.()
    this.cancelaChamada = null
    const candidato = () =>
      this.sabeApps
        ? this.appsNoMic.find((a) => (this.silencioDoApp.get(a.id) ?? 0) <= this.agora())
        : this.microfoneEmUso && !this.microfoneDaPagina
          ? null
          : undefined
    if (!this.microfoneEmUso || candidato() === undefined) {
      if (this.convite?.c.motivo === 'chamada') this.tiraConvite()
      return
    }
    this.cancelaChamada = this.espera(CHAMADA_APOS_MS, () => {
      this.cancelaChamada = null
      const app = candidato()
      if (app === undefined || this.gravando || this.convite) return
      if (this.agora() < this.silencioAte) return
      if (app) this.silencioDoApp.set(app.id, this.agora() + SILENCIO_CHAMADA_MS)
      const evento = this.eventoPerto()
      const titulo = evento
        ? tr('meeting.areYouIn', { titulo: evento.titulo })
        : app
          ? tr('meeting.callIn', { nome: app.nome })
          : tr('meeting.call')
      this.poeConvite(
        {
          id: `chamada-${this.agora()}`,
          motivo: 'chamada',
          titulo: curto(titulo, LIMITES_NOTCH.nome),
          link: false,
          ...(app ? { app: curto(app.nome, LIMITES_NOTCH.nome) } : {}),
        },
        evento,
        null,
      )
      this.appDoConvite = app ?? null
    })
  }

  private eventoPerto(): EventoAgenda | null {
    const agora = this.agora()
    let melhor: EventoAgenda | null = null
    for (const e of this.eventos.values())
      if (
        Math.abs(e.inicio - agora) <= EVENTO_PERTO_MS &&
        (!melhor || Math.abs(e.inicio - agora) < Math.abs(melhor.inicio - agora))
      )
        melhor = e
    return melhor
  }

  private confereFim() {
    if (!this.appsDaGravacao.size) for (const a of this.appsNoMic) this.appsDaGravacao.add(a.id)
    if (!this.sabeApps || !this.appsDaGravacao.size || this.naoPerguntaFim) return
    const ainda = this.appsNoMic.some((a) => this.appsDaGravacao.has(a.id))
    if (ainda) {
      this.cancelaFim?.()
      this.cancelaFim = null
      if (this.convite?.c.motivo === 'fim') {
        this.cancelaParada?.()
        this.cancelaParada = null
        this.tiraConvite()
      }
      return
    }
    if (this.cancelaFim || this.convite?.c.motivo === 'fim') return
    this.cancelaFim = this.espera(FIM_APOS_MS, () => {
      this.cancelaFim = null
      if (!this.gravando || this.appsNoMic.some((a) => this.appsDaGravacao.has(a.id))) return
      const id = `fim-${this.agora()}`
      this.poeConvite(
        { id, motivo: 'fim', titulo: tr('meeting.ended'), detalhe: tr('meeting.stopIn'), link: false },
        null,
        null,
      )
      this.cancelaParada = this.espera(PARA_SOZINHO_MS, () => {
        this.cancelaParada = null
        if (!this.gravando || this.convite?.c.id !== id) return
        this.tiraConvite()
        this.d.registra(tr('notch.log.callEnded'))
        this.d.pagina({ tipo: 'terminar' })
      })
    })
  }

  private poeConvite(c: ConviteNotch, evento: EventoAgenda | null, duraMs: number | null) {
    this.cancelaConvite?.()
    this.convite = { c, evento }
    this.d.envia({ v: 1, tipo: 'convite', convite: c })
    this.cancelaConvite =
      duraMs === null
        ? null
        : this.espera(duraMs, () => {
            if (this.convite?.c.id === c.id) this.tiraConvite()
          })
  }

  private tiraConvite() {
    this.cancelaConvite?.()
    this.cancelaConvite = null
    this.appDoConvite = null
    if (!this.convite) return
    this.convite = null
    this.d.envia({ v: 1, tipo: 'convite', convite: null })
  }
}

function hash(s: string) {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (Math.imul(31, h) + s.charCodeAt(i)) | 0
  return h
}
