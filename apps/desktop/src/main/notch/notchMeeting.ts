import {
  type EventSchedule,
  type MicrophoneApp,
  NOTCH_LIMITS,
  type NotchInput,
  type NotchInvite,
  type NotchMeeting,
  type NotchOutput,
  readNotchInput,
  writeNotch,
} from '@broto/types'
import { currentLocale, tr } from '../i18n'

export type PageAction =
  { tipo: 'gravar'; eventoId?: string; titulo?: string } | { tipo: 'terminar' } | { tipo: 'abrir' }

export interface PageState {
  reuniao: NotchMeeting | null
  microfone: boolean
  pronta?: string
}

export interface NotchMeetingDeps {
  envia: (m: NotchInput) => void
  pagina: (a: PageAction) => void
  abreLink: (url: string) => void
  abreJanela: () => void
  registra: (text: string) => void
  ignorados?: () => string[]
  ignora?: (app: MicrophoneApp) => void
  agora?: () => number
  espera?: (ms: number, fn: () => void) => () => void
}

export const AFTER_CALL_MS = 15_000
export const CALL_SILENCE_MS = 10 * 60_000
export const AFTER_END_MS = 5000
export const STOPS_ALONE_MS = 30_000
const NEAR_EVENT_MS = 15 * 60_000

export const NOT_CALL = [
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
const isNotCall = (a: MicrophoneApp) => {
  const x = `${a.id} ${a.nome}`.toLowerCase()
  return NOT_CALL.some((p) => x.includes(p))
}
export const INVITE_UNTIL_AFTER_MS = 10 * 60_000

const ID = /^[A-Za-z0-9_.:-]{1,128}$/

const short = (t: string, max: number) => {
  let s = ''
  for (const c of t.replace(/\s+/g, ' ').trim()) {
    const n = c.charCodeAt(0)
    if (n >= 0x20 && n !== 0x7f) s += c
  }
  return s.length > max ? `${s.slice(0, max - 1)}…` : s
}

const hour = (t: number) =>
  new Date(t).toLocaleTimeString(currentLocale(), { hour: '2-digit', minute: '2-digit' })

export class MeetingInNotch {
  private convite: { c: NotchInvite; evento: EventSchedule | null } | null = null
  private gravando = false
  private microfoneDaPagina = false
  private microfoneEmUso = false
  private appsNoMic: MicrophoneApp[] = []
  private sabeApps = false
  private silencioAte = 0
  private readonly silencioDoApp = new Map<string, number>()
  private appDoConvite: MicrophoneApp | null = null
  private appsDaGravacao = new Set<string>()
  private naoPerguntaFim = false
  private cancelaFim: (() => void) | null = null
  private cancelaParada: (() => void) | null = null
  private readonly eventos = new Map<string, EventSchedule>()
  private readonly dispensados = new Set<string>()
  private cancelaChamada: (() => void) | null = null
  private cancelaConvite: (() => void) | null = null
  private readonly agora: () => number
  private readonly espera: (ms: number, fn: () => void) => () => void

  constructor(private readonly d: NotchMeetingDeps) {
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

  pageState(e: PageState) {
    const r = e.reuniao
      ? {
          ...e.reuniao,
          titulo: short(e.reuniao.titulo, NOTCH_LIMITS.nome) || tr('meeting.title'),
          falas: e.reuniao.falas
            .slice(-NOTCH_LIMITS.falasReuniao)
            .map((f) => ({ eu: f.eu, texto: short(f.texto, NOTCH_LIMITS.texto) }))
            .filter((f) => f.texto),
        }
      : null
    const m: NotchInput = { v: 1, tipo: 'reuniao', reuniao: r }
    if (!readNotchInput(writeNotch(m).trim()).ok) {
      this.d.registra(tr('notch.log.meetingFormat'))
      return
    }
    this.microfoneDaPagina = e.microfone
    const comecou = !this.gravando && r !== null
    const stopped = this.gravando && r === null
    this.gravando = r !== null
    if (comecou) {
      this.takeInvite()
      this.appsDaGravacao = new Set(this.appsNoMic.map((a) => a.id))
      this.naoPerguntaFim = false
    }
    if (stopped) {
      this.appsDaGravacao.clear()
      this.cancelaFim?.()
      this.cancelaFim = null
      this.cancelaParada?.()
      this.cancelaParada = null
      if (this.convite?.c.motivo === 'fim') this.takeInvite()
    }
    this.d.envia(m)
    if (e.pronta)
      this.d.envia({
        v: 1,
        tipo: 'reacao',
        agente: 'broto',
        reacao: 'entrega',
        texto: short(`Notas prontas: ${e.pronta}`, NOTCH_LIMITS.texto),
      })
  }

  startingEvent(e: EventSchedule) {
    this.eventos.set(`${e.id}:${e.inicio}`, e)
    for (const [k, ev] of this.eventos) if (ev.fim < this.agora() - NEAR_EVENT_MS) this.eventos.delete(k)
    if (this.gravando || this.dispensados.has(`${e.id}:${e.inicio}`)) return
    const id = ID.test(e.id) ? e.id : `evt-${Math.abs(hash(e.id))}`
    const people =
      e.participantes.length > 1 ? ` · ${tr('meeting.people', { n: e.participantes.length })}` : ''
    this.putInvite(
      {
        id,
        motivo: 'agenda',
        titulo: short(e.titulo, NOTCH_LIMITS.nome) || tr('meeting.title'),
        detalhe: short(
          `${e.inicio > this.agora() ? tr('meeting.startsAt', { hora: hour(e.inicio) }) : tr('meeting.started')}${people}`,
          NOTCH_LIMITS.nome,
        ),
        link: Boolean(e.link),
      },
      e,
      Math.max(0, e.inicio + INVITE_UNTIL_AFTER_MS - this.agora()),
    )
  }

  output(m: NotchOutput) {
    switch (m.tipo) {
      case 'gravar': {
        if (this.gravando) return
        const c = this.convite
        if (m.id !== null && c?.c.id !== m.id) return this.d.registra(tr('notch.log.inviteNotInNotch'))
        const event = m.id !== null ? (c?.evento ?? null) : null
        this.takeInvite()
        if (m.entrar && event?.link) this.d.abreLink(event.link)
        this.d.pagina(
          event ? { tipo: 'gravar', eventoId: event.id, titulo: event.titulo } : { tipo: 'gravar' },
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
        if (c.c.motivo === 'chamada') this.silencioAte = this.agora() + CALL_SILENCE_MS
        if (c.c.motivo === 'fim') {
          this.naoPerguntaFim = true
          this.cancelaParada?.()
          this.cancelaParada = null
        }
        this.takeInvite()
        return
      }
      case 'ignorar': {
        const app = this.appDoConvite
        if (this.convite?.c.id !== m.id || !app) return
        this.d.ignora?.(app)
        this.d.registra(tr('notch.log.mute', { nome: app.nome }))
        this.takeInvite()
        return
      }
      case 'microfone':
        return this.microphone(m.emUso, m.apps)
    }
  }

  private microphone(inUsage: boolean, apps?: MicrophoneApp[]) {
    this.microfoneEmUso = inUsage
    if (apps !== undefined) this.sabeApps = true
    const ignorados = new Set(this.d.ignorados?.() ?? [])
    this.appsNoMic = inUsage ? (apps ?? []).filter((a) => !ignorados.has(a.id) && !isNotCall(a)) : []
    if (this.gravando) return this.checkEnd()
    this.cancelaChamada?.()
    this.cancelaChamada = null
    const candidate = () =>
      this.sabeApps
        ? this.appsNoMic.find((a) => (this.silencioDoApp.get(a.id) ?? 0) <= this.agora())
        : this.microfoneEmUso && !this.microfoneDaPagina
          ? null
          : undefined
    if (!this.microfoneEmUso || candidate() === undefined) {
      if (this.convite?.c.motivo === 'chamada') this.takeInvite()
      return
    }
    this.cancelaChamada = this.espera(AFTER_CALL_MS, () => {
      this.cancelaChamada = null
      const app = candidate()
      if (app === undefined || this.gravando || this.convite) return
      if (this.agora() < this.silencioAte) return
      if (app) this.silencioDoApp.set(app.id, this.agora() + CALL_SILENCE_MS)
      const event = this.nearEvent()
      const title = event
        ? tr('meeting.areYouIn', { titulo: event.titulo })
        : app
          ? tr('meeting.callIn', { nome: app.nome })
          : tr('meeting.call')
      this.putInvite(
        {
          id: `chamada-${this.agora()}`,
          motivo: 'chamada',
          titulo: short(title, NOTCH_LIMITS.nome),
          link: false,
          ...(app ? { app: short(app.nome, NOTCH_LIMITS.nome) } : {}),
        },
        event,
        null,
      )
      this.appDoConvite = app ?? null
    })
  }

  private nearEvent(): EventSchedule | null {
    const now = this.agora()
    let best: EventSchedule | null = null
    for (const e of this.eventos.values())
      if (
        Math.abs(e.inicio - now) <= NEAR_EVENT_MS &&
        (!best || Math.abs(e.inicio - now) < Math.abs(best.inicio - now))
      )
        best = e
    return best
  }

  private checkEnd() {
    if (!this.appsDaGravacao.size) for (const a of this.appsNoMic) this.appsDaGravacao.add(a.id)
    if (!this.sabeApps || !this.appsDaGravacao.size || this.naoPerguntaFim) return
    const still = this.appsNoMic.some((a) => this.appsDaGravacao.has(a.id))
    if (still) {
      this.cancelaFim?.()
      this.cancelaFim = null
      if (this.convite?.c.motivo === 'fim') {
        this.cancelaParada?.()
        this.cancelaParada = null
        this.takeInvite()
      }
      return
    }
    if (this.cancelaFim || this.convite?.c.motivo === 'fim') return
    this.cancelaFim = this.espera(AFTER_END_MS, () => {
      this.cancelaFim = null
      if (!this.gravando || this.appsNoMic.some((a) => this.appsDaGravacao.has(a.id))) return
      const id = `fim-${this.agora()}`
      this.putInvite(
        { id, motivo: 'fim', titulo: tr('meeting.ended'), detalhe: tr('meeting.stopIn'), link: false },
        null,
        null,
      )
      this.cancelaParada = this.espera(STOPS_ALONE_MS, () => {
        this.cancelaParada = null
        if (!this.gravando || this.convite?.c.id !== id) return
        this.takeInvite()
        this.d.registra(tr('notch.log.callEnded'))
        this.d.pagina({ tipo: 'terminar' })
      })
    })
  }

  private putInvite(c: NotchInvite, event: EventSchedule | null, duraMs: number | null) {
    this.cancelaConvite?.()
    this.convite = { c, evento: event }
    this.d.envia({ v: 1, tipo: 'convite', convite: c })
    this.cancelaConvite =
      duraMs === null
        ? null
        : this.espera(duraMs, () => {
            if (this.convite?.c.id === c.id) this.takeInvite()
          })
  }

  private takeInvite() {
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
