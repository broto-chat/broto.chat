import {
  MAXIMUM_MEETING_MS,
  MAXIMUM_MEETING_SNIPPET_MS,
  type Meeting,
  MINIMUM_MEETING_SNIPPET_MS,
  type SpeechSide,
  TARGET_MEETING_SNIPPET_MS,
} from '@broto/types'
import { useSyncExternalStore } from 'react'
import { ApiError, api } from '../../client/api'
import { listenNotices } from '../../client/store'
import { currentLanguage, t } from '../../common/i18n'
import { listenFlow, prepareDictation } from '../../common/liveDictation'
import { DICTATION_RATE, encodeWav, Resampler, Slicer } from '../../primitives/dictation'
import { noticesNotify } from '../../primitives/Notices'
import { forgetSnippet, savedSnippets, saveSnippet } from './savedSnippets'
import {
  FULL_DISK_NOTICE,
  failureDestination,
  NOTICE_WITHOUT_CONNECTION,
  SAVED_NOTICE_ON_FINISH,
  WAIT_FULL_DISK_MS,
} from './snippetSend'

export const nowTitle = () =>
  t('meetings.defaultTitle', {
    date: new Date().toLocaleString(currentLanguage(), {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }),
  })

export type SourceSituation = 'ouvindo' | 'religando' | 'sem-som' | 'recusado' | 'parou' | 'desligado'

export interface MeetingRecording {
  ws: string
  reuniaoId: string
  titulo: string
  falas: { eu: boolean; texto: string }[]
  inicio: number
  decorrido: number
  fontes: Record<SpeechSide, SourceSituation>
  pendentes: number
  niveis: Record<SpeechSide, number>
  terminando: boolean
  aviso: string | null
}

interface Side {
  fecha: () => void
  reamostrador: Resampler | null
  fatiador: Slicer
  fila: QueueItem[]
  enviando: boolean
  deslocamento: number
}

const newSlicer = () =>
  new Slicer({
    pausaMs: 600,
    antesMs: 600,
    minimoMs: MINIMUM_MEETING_SNIPPET_MS,
    alvoMs: TARGET_MEETING_SNIPPET_MS,
    maximoMs: MAXIMUM_MEETING_SNIPPET_MS,
  })

interface QueueItem {
  id: string
  inicio: number
  fim: number
  wav: Uint8Array<ArrayBuffer>
}

function putInQueue(who: SpeechSide, l: Side, t: { inicio: number; audio: Float32Array }) {
  const g = current
  if (!g) return
  const start = ((t.inicio + l.deslocamento) / DICTATION_RATE) * 1000
  const item: QueueItem = {
    id: snippetNewId(),
    inicio: start,
    fim: start + (t.audio.length / DICTATION_RATE) * 1000,
    wav: encodeWav(t.audio, DICTATION_RATE) as Uint8Array<ArrayBuffer>,
  }
  l.fila.push(item)
  void saveSnippet({ ...item, ws: g.ws, reuniaoId: g.reuniaoId, quem: who, em: Date.now() })
}
const snippetNewId = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`

let current: MeetingRecording | null = null
const sides: Partial<Record<SpeechSide, Side>> = {}
let clock: ReturnType<typeof setInterval> | null = null
const listeners = new Set<() => void>()

const change = (d: Partial<MeetingRecording> | null) => {
  current = d === null ? null : current ? { ...current, ...d } : null
  for (const f of listeners) f()
}
const account = () =>
  Object.values(sides).reduce((n, l) => n + (l?.fila.length ?? 0) + (l?.enviando ? 1 : 0), 0)

export const currentRecording = () => current

export function useMeetingRecording(): MeetingRecording | null {
  return useSyncExternalStore((f) => {
    listeners.add(f)
    return () => listeners.delete(f)
  }, currentRecording)
}

export const inComputerApp = () => typeof window !== 'undefined' && 'brotoApp' in window

let fullDiskUntil = 0
let stayedSaved = false

async function send(who: SpeechSide) {
  const l = sides[who]
  const g = current
  if (!l || !g || l.enviando) return
  l.enviando = true
  try {
    while (l.fila.length) {
      const item = l.fila[0] as Side['fila'][number]
      let attempts = 0
      while (Date.now() >= fullDiskUntil) {
        try {
          await api.trechoReuniao(g.ws, g.reuniaoId, {
            quem: who,
            inicio: item.inicio,
            fim: item.fim,
            wav: item.wav,
          })
          void forgetSnippet(item.id)
          if (current?.aviso) change({ aviso: null })
          if (stayedSaved) {
            stayedSaved = false
            void resendSaved()
          }
          break
        } catch (e) {
          const destination = failureDestination(e instanceof ApiError ? e.status : null, ++attempts)
          if (destination === 'descarta') {
            change({ aviso: (e as Error).message })
            for (const x of l.fila) void forgetSnippet(x.id)
            l.fila.length = 0
            return
          }
          if (destination === 'disco_cheio') {
            fullDiskUntil = Date.now() + WAIT_FULL_DISK_MS
            stayedSaved = true
            change({ aviso: t(FULL_DISK_NOTICE) })
            break
          }
          if (destination === 'guarda') {
            stayedSaved = true
            change({ aviso: t(NOTICE_WITHOUT_CONNECTION) })
            break
          }
          await new Promise((ok) => setTimeout(ok, 1000 * attempts))
        }
      }
      l.fila.shift()
      change({ pendentes: account() })
    }
  } finally {
    l.enviando = false
    change({ pendentes: account() })
  }
}

const levels: Record<SpeechSide, number> = { eu: 0, outros: 0 }
let shownLevel = 0

function listen(who: SpeechSide, raw: Float32Array, rate: number) {
  const l = sides[who]
  if (!l || current?.terminando) return
  let sum = 0
  for (const v of raw) sum += v * v
  levels[who] = Math.min(1, Math.sqrt(Math.sqrt(sum / Math.max(1, raw.length))) * 1.6)
  if (Date.now() - shownLevel > 120) {
    shownLevel = Date.now()
    change({ niveis: { ...levels } })
  }
  l.reamostrador ??= new Resampler(rate)
  for (const t of l.fatiador.pushWithPosition(l.reamostrador.push(raw))) putInQueue(who, l, t)
  if (l.fila.length) {
    change({ pendentes: account() })
    void send(who)
  }
}

async function enable(who: SpeechSide, stream: MediaStream) {
  const before = sides[who]
  const l: Side = {
    fecha: () => {},
    reamostrador: null,
    fatiador: newSlicer(),
    fila: before?.fila ?? [],
    enviando: before?.enviando ?? false,
    deslocamento: current
      ? Math.max(0, Math.round(((Date.now() - current.inicio) / 1000) * DICTATION_RATE))
      : 0,
  }
  sides[who] = l
  l.fecha = await listenFlow(stream, (x, rate) => listen(who, x, rate))
  if (who === 'outros') callSoundWatcher(stream)
}

interface SoundBridge {
  comeca: () => Promise<boolean>
  para: () => Promise<void>
  aoEstado: (f: (e: unknown) => void) => () => void
  aoAudio: (f: (ms: number, pcm: Uint8Array) => void) => () => void
}
const soundBridge = (): SoundBridge | undefined =>
  (window as { brotoApp?: { plataforma?: string; som?: SoundBridge } }).brotoApp?.som

type NativeState = { estado: 'ouvindo' | 'religando' | 'sem-permissao' | 'indisponivel'; fone: boolean }
const readNativeState = (e: unknown): NativeState | null => {
  if (typeof e !== 'object' || e === null) return null
  const x = e as Record<string, unknown>
  return ['ouvindo', 'religando', 'sem-permissao', 'indisponivel'].includes(x.estado as string)
    ? { estado: x.estado as NativeState['estado'], fone: x.fone === true }
    : null
}
const NATIVE_SITUATION: Record<NativeState['estado'], SourceSituation> = {
  ouvindo: 'ouvindo',
  religando: 'religando',
  'sem-permissao': 'recusado',
  indisponivel: 'desligado',
}

export function silenceBefore(received: number, ms: number, rate = DICTATION_RATE): number {
  const target = Math.round((ms / 1000) * rate)
  const miss = target - received
  if (miss < rate / 10) return 0
  return Math.min(miss, rate * 600)
}

let nativeSound: { solta: () => void; fone: boolean } | null = null
let nativeStart = 0

async function openNativeSound(): Promise<{ situacao: SourceSituation; fone: boolean } | null> {
  const bridge = soundBridge()
  if (!bridge) return null
  let first: (e: NativeState | null) => void = () => {}
  const reached = new Promise<NativeState | null>((ok) => {
    first = ok
  })
  const take = bridge.aoEstado((e) => first(readNativeState(e)))
  nativeStart = Date.now()
  const enabled = await bridge.comeca().catch(() => false)
  const state = enabled
    ? await Promise.race([reached, new Promise<null>((ok) => setTimeout(() => ok(null), 3000))])
    : null
  take()
  if (!state || state.estado === 'indisponivel') {
    void bridge.para().catch(() => {})
    return null
  }
  return { situacao: NATIVE_SITUATION[state.estado], fone: state.fone }
}

function enableNative(phone: boolean) {
  const bridge = soundBridge()
  if (!bridge) return
  const l: Side = {
    fecha: () => {},
    reamostrador: null,
    fatiador: newSlicer(),
    fila: sides.outros?.fila ?? [],
    enviando: sides.outros?.enviando ?? false,
    deslocamento: current
      ? Math.max(0, Math.round(((nativeStart - current.inicio) / 1000) * DICTATION_RATE))
      : 0,
  }
  sides.outros = l
  let received = 0
  const removeAudio = bridge.aoAudio((ms, pcm) => {
    if (sides.outros !== l) return
    const n = Math.floor(pcm.byteLength / 2)
    const data = new DataView(pcm.buffer, pcm.byteOffset, n * 2)
    const silence = silenceBefore(received, ms)
    const x = new Float32Array(silence + n)
    for (let i = 0; i < n; i++) x[silence + i] = data.getInt16(i * 2, true) / 32768
    received += x.length
    listen('outros', x, DICTATION_RATE)
  })
  const removeState = bridge.aoEstado((e) => {
    const s = readNativeState(e)
    if (!s || !current || current.terminando || sides.outros !== l) return
    if (s.estado === 'indisponivel') {
      nativeSound?.solta()
      nativeSound = null
      void reconnectCallSound(false)
      return
    }
    if (current.fontes.outros !== NATIVE_SITUATION[s.estado])
      change({ fontes: { ...current.fontes, outros: NATIVE_SITUATION[s.estado] } })
  })
  nativeSound = {
    fone: phone,
    solta: () => {
      removeAudio()
      removeState()
      void bridge.para().catch(() => {})
    },
  }
  l.fecha = () => {
    nativeSound?.solta()
    nativeSound = null
  }
}

const MUTED_MAXIMUM_MS = 4000
const RECONNECT_ATTEMPTS = 3
let reconnecting = false
let reconnectAttempts = 0

function callSoundWatcher(stream: MediaStream) {
  const range = stream.getAudioTracks()[0]
  if (!range) return
  let muted: ReturnType<typeof setTimeout> | null = null
  const fell = () => {
    if (muted) clearTimeout(muted)
    muted = null
    if (!sides.outros || !current || current.terminando) return
    if (inComputerApp()) void reconnectCallSound(false)
    else change({ fontes: { ...current.fontes, outros: 'parou' } })
  }
  range.addEventListener('ended', fell)
  range.addEventListener('mute', () => {
    if (!muted) muted = setTimeout(fell, MUTED_MAXIMUM_MS)
  })
  range.addEventListener('unmute', () => {
    if (muted) clearTimeout(muted)
    muted = null
  })
}

export async function reconnectCallSound(ofPerson = true): Promise<boolean> {
  const g = current
  if (!g || g.terminando || reconnecting) return false
  if (!ofPerson && ++reconnectAttempts > RECONNECT_ATTEMPTS) {
    change({ fontes: { ...g.fontes, outros: 'parou' } })
    return false
  }
  reconnecting = true
  try {
    if (nativeSound) {
      const l = sides.outros
      l?.fecha()
      const native = await openNativeSound()
      if (native && current && !current.terminando && current.reuniaoId === g.reuniaoId) {
        enableNative(native.fone)
        change({ fontes: { ...current.fontes, outros: native.situacao } })
        return true
      }
    }
    const l = sides.outros
    if (l) {
      l.fecha()
      const open = l.fatiador.closeWithPosition()
      if (open) putInQueue('outros', l, open)
      if (l.fila.length) void send('outros')
    }
    const call = await openCallSound()
    if (!current || current.terminando || current.reuniaoId !== g.reuniaoId) {
      for (const t of call.stream?.getTracks() ?? []) t.stop()
      return false
    }
    if (!call.stream) {
      change({ fontes: { ...current.fontes, outros: 'parou' } })
      return false
    }
    await enable('outros', call.stream)
    if (ofPerson) reconnectAttempts = 0
    change({ fontes: { ...current.fontes, outros: 'ouvindo' } })
    return true
  } finally {
    reconnecting = false
  }
}

const EXPIRED_CLICK = ['InvalidStateError', 'InvalidAccessError']

async function openCallSound(): Promise<{
  stream: MediaStream | null
  situacao: SourceSituation
  expired?: boolean
}> {
  if (!navigator.mediaDevices?.getDisplayMedia) return { stream: null, situacao: 'desligado' }
  try {
    const s = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 1, width: 320, height: 180 },
      audio: true,
    })
    return soundSituation(s, inComputerApp())
  } catch (e) {
    return { stream: null, situacao: 'recusado', expired: EXPIRED_CLICK.includes((e as Error).name) }
  }
}

export function soundSituation(
  s: MediaStream,
  inApp: boolean,
): { stream: MediaStream | null; situacao: SourceSituation } {
  const audio = s.getAudioTracks().filter((t) => t.readyState !== 'ended')
  const video = s.getVideoTracks()
  if (!audio.length) {
    for (const t of s.getTracks()) t.stop()
    return { stream: null, situacao: inApp ? 'recusado' : 'sem-som' }
  }
  for (const v of video) v.stop()
  return { stream: new MediaStream(audio), situacao: 'ouvindo' }
}

type RecordOrder = { titulo: string; eventoId?: string } | { existente: Meeting }

export const voiceWait = { unknownMs: 3500, knownMs: 1000 }
const withEngine = new Set<string>()

export async function checkVoice(ws: string) {
  const v = await prepareDictation(ws)
  if (v.answered) {
    if (v.motivo) withEngine.delete(ws)
    else withEngine.add(ws)
  }
  return v
}

export class SlowStartError extends Error {
  constructor() {
    super(t('meetings.record.slow'))
  }
}

async function requireEngine(ws: string) {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<null>((ok) => {
    timer = setTimeout(() => ok(null), withEngine.has(ws) ? voiceWait.knownMs : voiceWait.unknownMs)
  })
  const v = await Promise.race([checkVoice(ws), late])
  clearTimeout(timer)
  if (v?.motivo) throw new Error(v.motivo)
  if (!v && !withEngine.has(ws)) throw new SlowStartError()
}

export const microphoneWait = { noticeMs: 3000 }

export class DroppedStartError extends Error {}

let dropMicrophoneWait: (() => void) | null = null
const setMicrophoneWait = (next: typeof dropMicrophoneWait) => {
  dropMicrophoneWait = next
  for (const f of listeners) f()
}

export const waitingForMicrophone = () => dropMicrophoneWait !== null

export function useWaitingForMicrophone() {
  return useSyncExternalStore((f) => {
    listeners.add(f)
    return () => listeners.delete(f)
  }, waitingForMicrophone)
}

export const cancelMicrophoneWait = () => dropMicrophoneWait?.()

async function askMicrophone(audio: MediaTrackConstraints): Promise<MediaStream | null> {
  const asked = navigator.mediaDevices.getUserMedia({ audio }).catch(() => null)
  let drop = () => {}
  const dropped = new Promise<'dropped'>((ok) => {
    drop = () => ok('dropped')
  })
  const timer = setTimeout(() => setMicrophoneWait(drop), microphoneWait.noticeMs)
  const mic = await Promise.race([asked, dropped])
  clearTimeout(timer)
  if (dropMicrophoneWait === drop) setMicrophoneWait(null)
  if (mic !== 'dropped') return mic
  void asked.then((late) => {
    for (const t of late?.getTracks() ?? []) t.stop()
  })
  throw new DroppedStartError()
}

let stalled: { ws: string; order: RecordOrder } | null = null
const stall = (next: typeof stalled) => {
  stalled = next
  for (const f of listeners) f()
}

export function useStalledRecording() {
  return useSyncExternalStore(
    (f) => {
      listeners.add(f)
      return () => listeners.delete(f)
    },
    () => stalled,
  )
}

export const dismissStalled = () => stall(null)

export const retryStalled = (s: NonNullable<typeof stalled>) => record(s.ws, s.order)

export function notifyRecordFailure(e: unknown) {
  if (!(e instanceof SlowStartError || e instanceof DroppedStartError))
    noticesNotify((e as Error).message, { erro: true })
}

export function startMeeting(ws: string, title: string, eventId?: string): Promise<Meeting> {
  return record(ws, { titulo: title, ...(eventId ? { eventoId: eventId } : {}) })
}

export function continueMeeting(ws: string, meeting: Meeting): Promise<Meeting> {
  return record(ws, { existente: meeting })
}

async function record(ws: string, o: RecordOrder): Promise<Meeting> {
  stall(null)
  cancelMicrophoneWait()
  try {
    return await capture(ws, o)
  } catch (e) {
    if (e instanceof SlowStartError) stall({ ws, order: o })
    throw e
  }
}

async function capture(ws: string, o: RecordOrder): Promise<Meeting> {
  if (current) throw new Error(t('meetings.record.alreadyRecording'))
  if (!navigator.mediaDevices?.getUserMedia || typeof AudioContext === 'undefined')
    throw new Error(t('meetings.record.noBrowserAudio'))
  await requireEngine(ws)
  const native = await openNativeSound()
  const call = native ? { stream: null, situacao: native.situacao } : await openCallSound()
  if ('expired' in call && call.expired) throw new SlowStartError()
  const mic = await askMicrophone({
    echoCancellation: !native?.fone,
    noiseSuppression: true,
    autoGainControl: true,
  }).catch((e) => {
    for (const t of call.stream?.getTracks() ?? []) t.stop()
    if (native) void soundBridge()?.para()
    throw e
  })
  if (!mic && !call.stream && !native) throw new Error(t('meetings.record.noAccess'))
  let r: Meeting
  try {
    r = 'existente' in o ? o.existente : await api.criaReuniao(ws, o.titulo, o.eventoId)
  } catch (e) {
    for (const t of [...(mic?.getTracks() ?? []), ...(call.stream?.getTracks() ?? [])]) t.stop()
    if (native) void soundBridge()?.para()
    throw e
  }
  current = {
    ws,
    reuniaoId: r.id,
    titulo: r.titulo,
    falas: [],
    inicio: 'existente' in o ? o.existente.inicio : native ? nativeStart : Date.now(),
    decorrido: 0,
    fontes: { eu: mic ? 'ouvindo' : 'recusado', outros: call.situacao },
    pendentes: 0,
    niveis: { eu: 0, outros: 0 },
    terminando: false,
    aviso: null,
  }
  if (mic) await enable('eu', mic)
  if (native) {
    reconnectAttempts = 0
    enableNative(native.fone)
  } else if (call.stream) {
    reconnectAttempts = 0
    await enable('outros', call.stream)
  }
  change({})
  clock = setInterval(() => {
    if (!current) return
    const elapsed = Date.now() - current.inicio
    change({ decorrido: elapsed })
    if (elapsed >= MAXIMUM_MEETING_MS) void finishMeeting()
  }, 1000)
  addEventListener('beforeunload', safe)
  stopListening = listenNotices((a) => {
    if (!current) return
    if (a.tipo === 'reuniao' && a.reuniao.id === current.reuniaoId && a.reuniao.titulo !== current.titulo)
      change({ titulo: a.reuniao.titulo })
    if (a.tipo === 'reuniao-trecho' && a.reuniaoId === current.reuniaoId) {
      const utterances = a.removido
        ? current.falas.filter((f) => f.texto !== a.trecho.texto)
        : [...current.falas, { eu: a.trecho.quem === 'eu', texto: a.trecho.texto }].slice(-3)
      change({ falas: utterances })
    }
  })
  return r
}
let stopListening: (() => void) | null = null

function safe(e: BeforeUnloadEvent) {
  e.preventDefault()
}

export async function finishMeeting(): Promise<void> {
  const g = current
  if (!g || g.terminando) return
  change({ terminando: true })
  if (clock) clearInterval(clock)
  clock = null
  for (const who of ['eu', 'outros'] as const) {
    const l = sides[who]
    if (!l) continue
    l.fecha()
    const last = l.fatiador.closeWithPosition()
    if (last) putInQueue(who, l, last)
  }
  change({ pendentes: account() })
  await Promise.all((['eu', 'outros'] as const).map((q) => send(q)))
  while (account() > 0) await new Promise((ok) => setTimeout(ok, 200))
  removeEventListener('beforeunload', safe)
  stopListening?.()
  stopListening = null
  delete sides.eu
  delete sides.outros
  try {
    if (!(await savedLeftover(g.reuniaoId))) await api.terminaReuniao(g.ws, g.reuniaoId)
  } finally {
    change(null)
  }
}

export async function savedLeftover(meetingId: string): Promise<boolean> {
  await resendSaved().catch(() => 0)
  const leftover = (await savedSnippets()).some((t) => t.reuniaoId === meetingId)
  if (leftover) noticesNotify(t(SAVED_NOTICE_ON_FINISH), { erro: true })
  return leftover
}

let resending = false
export async function resendSaved(): Promise<number> {
  if (resending) return 0
  resending = true
  let sent = 0
  try {
    const inQueue = new Set(Object.values(sides).flatMap((l) => l?.fila.map((x) => x.id) ?? []))
    const saved = (await savedSnippets()).filter((t) => !inQueue.has(t.id)).sort((a, b) => a.em - b.em)
    for (const t of saved) {
      try {
        await api.trechoReuniao(t.ws, t.reuniaoId, { quem: t.quem, inicio: t.inicio, fim: t.fim, wav: t.wav })
        await forgetSnippet(t.id)
        sent++
      } catch (e) {
        if (e instanceof ApiError && [400, 403, 404, 409, 413, 415].includes(e.status))
          await forgetSnippet(t.id)
        else break
      }
    }
  } finally {
    resending = false
  }
  return sent
}
