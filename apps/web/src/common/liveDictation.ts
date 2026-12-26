import { DICTATION_LIMIT_MS } from '@broto/types'
import { useRef, useState } from 'react'
import { api } from '../client/api'
import { useDropMicrophoneOnExit } from '../hooks/microphone'
import { DICTATION_RATE, encodeWav, mergeSaid, Resampler, Slicer } from '../primitives/dictation'
import { microphoneMark } from '../primitives/microphoneInUse'
import { t } from './i18n'

export const withoutSound = () => t('common.dictation.noSound')
export const withoutSpeech = () => t('common.dictation.noSpeech')

export async function prepareDictation(
  ws: string,
): Promise<{ motivo: string | null; provisorio: boolean; answered: boolean }> {
  const v = await api.voz(ws).catch(() => null)
  if (!v) return { motivo: null, provisorio: false, answered: false }
  if (v.transcreve) return { motivo: null, provisorio: v.local, answered: true }
  const downloading = v.locais.find((x) => x.situacao.estado === 'baixando')?.situacao
  return {
    motivo:
      downloading?.estado === 'baixando'
        ? t('common.dictation.downloading', {
            pct: Math.floor((100 * downloading.feitos) / Math.max(1, downloading.total)),
          })
        : t('common.dictation.noEngine'),
    provisorio: false,
    answered: true,
  }
}

const PROCESSOR = `registerProcessor('broto-microfone', class extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Float32Array(2048); this.n = 0 }
  process(entradas) {
    const c = entradas[0] && entradas[0][0]
    if (c) for (let i = 0; i < c.length; i++) {
      this.b[this.n++] = c[i]
      if (this.n === this.b.length) { this.port.postMessage(this.b); this.b = new Float32Array(2048); this.n = 0 }
    }
    return true
  }
})`

export async function openMicrophone(receive: (x: Float32Array, rate: number) => void): Promise<() => void> {
  if (!navigator.mediaDevices?.getUserMedia || typeof AudioContext === 'undefined')
    throw new Error(t('meetings.record.noBrowserAudio'))
  const stream = await navigator.mediaDevices
    .getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } })
    .catch(() => {
      throw new Error(t('common.dictation.noMic'))
    })
  const drop = microphoneMark()
  const fecha = await listenFlow(stream, receive).catch((e) => {
    drop()
    throw e
  })
  return () => {
    fecha()
    drop()
  }
}

export async function listenFlow(
  stream: MediaStream,
  receive: (x: Float32Array, rate: number) => void,
): Promise<() => void> {
  const ctx = new AudioContext()
  const source = ctx.createMediaStreamSource(stream)
  let inIn: AudioNode
  try {
    const url = URL.createObjectURL(new Blob([PROCESSOR], { type: 'text/javascript' }))
    await ctx.audioWorklet.addModule(url)
    URL.revokeObjectURL(url)
    const w = new AudioWorkletNode(ctx, 'broto-microfone')
    w.port.onmessage = (e) => receive(e.data as Float32Array, ctx.sampleRate)
    inIn = w
  } catch {
    const p = ctx.createScriptProcessor(4096, 1, 1)
    p.onaudioprocess = (e) => receive(e.inputBuffer.getChannelData(0).slice(), ctx.sampleRate)
    inIn = p
  }
  source.connect(inIn)
  const muted = ctx.createGain()
  muted.gain.value = 0
  inIn.connect(muted).connect(ctx.destination)
  await ctx.resume().catch(() => {})
  return () => {
    for (const t of stream.getTracks()) t.stop()
    source.disconnect()
    inIn.disconnect()
    void ctx.close().catch(() => {})
  }
}

interface Session {
  ws: string
  fecha: () => void
  fatiador: Slicer
  reamostrador: Resampler | null
  fila: { i: number; audio: Float32Array }[]
  ditos: string[]
  proximo: number
  provisorio: string
  provisorioDe: number
  provisorioEm: number
  comProvisorio: boolean
  emVoo: boolean
  inicio: number
  recebeuSom: boolean
  erro: string | null
  terminando: boolean
  aoFicarOciosa: (() => void) | null
}

export function useLiveDictation(o: {
  aoMudar: (text: string) => void
  aoAcabar: (text: string) => void
  aoErro: (message: string) => void
}) {
  const [state, setState] = useState<'parado' | 'ouvindo' | 'terminando'>('parado')
  const [elapsed, setElapsed] = useState(0)
  const s = useRef<Session | null>(null)
  const callback = useRef(o)
  callback.current = o
  const clock = useRef<ReturnType<typeof setInterval> | null>(null)

  const toClock = () => {
    if (clock.current) clearInterval(clock.current)
    clock.current = null
  }
  useDropMicrophoneOnExit(() => {
    if (clock.current) clearInterval(clock.current)
    s.current?.fecha()
    s.current = null
  })

  const show = (x: Session) => {
    if (s.current === x) callback.current.aoMudar(mergeSaid([...x.ditos, x.provisorio]))
  }

  const pump = (x: Session) => {
    if (x.emVoo || s.current !== x) return
    const t = x.fila.shift()
    if (t) {
      x.emVoo = true
      api
        .dita(x.ws, encodeWav(t.audio, DICTATION_RATE))
        .then((spoken) => {
          x.ditos[t.i] = spoken
          if (t.i >= x.proximo - 1 && !x.fila.length) x.provisorio = ''
        })
        .catch((e) => {
          x.ditos[t.i] = ''
          x.erro ??= (e as Error).message
        })
        .finally(() => {
          x.emVoo = false
          show(x)
          pump(x)
        })
      return
    }
    if (x.terminando) {
      x.aoFicarOciosa?.()
      return
    }
    const open = x.comProvisorio && Date.now() - x.provisorioEm > 900 ? x.fatiador.open() : null
    if (!open || open.length < DICTATION_RATE * 0.6 || open.length - x.provisorioDe < DICTATION_RATE * 0.4)
      return
    const from = x.proximo
    x.emVoo = true
    x.provisorioEm = Date.now()
    x.provisorioDe = open.length
    api
      .dita(x.ws, encodeWav(open, DICTATION_RATE))
      .then((spoken) => {
        if (x.proximo === from) x.provisorio = spoken
      })
      .catch(() => {})
      .finally(() => {
        x.emVoo = false
        show(x)
        pump(x)
      })
  }

  const receive = (x: Session, raw: Float32Array, rate: number) => {
    if (s.current !== x || x.terminando) return
    x.reamostrador ??= new Resampler(rate)
    const sound = x.reamostrador.push(raw)
    if (!x.recebeuSom && sound.some((v) => v !== 0)) x.recebeuSom = true
    for (const audio of x.fatiador.push(sound)) {
      x.fila.push({ i: x.proximo++, audio })
      x.provisorioDe = 0
    }
    pump(x)
  }

  const start = async (ws: string) => {
    if (s.current) return
    const { motivo, provisorio } = await prepareDictation(ws)
    if (motivo) return callback.current.aoErro(motivo)
    const x: Session = {
      ws,
      fecha: () => {},
      fatiador: new Slicer(),
      reamostrador: null,
      fila: [],
      ditos: [],
      proximo: 0,
      provisorio: '',
      provisorioDe: 0,
      provisorioEm: 0,
      comProvisorio: provisorio,
      emVoo: false,
      inicio: Date.now(),
      recebeuSom: false,
      erro: null,
      terminando: false,
      aoFicarOciosa: null,
    }
    s.current = x
    try {
      x.fecha = await openMicrophone((raw, rate) => receive(x, raw, rate))
    } catch (e) {
      s.current = null
      return callback.current.aoErro((e as Error).message)
    }
    if (s.current !== x) return x.fecha()
    x.inicio = Date.now()
    setState('ouvindo')
    setElapsed(0)
    clock.current = setInterval(() => {
      const d = Date.now() - x.inicio
      setElapsed(d)
      pump(x)
      if (d >= DICTATION_LIMIT_MS) void finish()
    }, 250)
  }

  const finish = async () => {
    const x = s.current
    if (!x || x.terminando) return
    x.terminando = true
    toClock()
    x.fecha()
    setState('terminando')
    const last = x.fatiador.close()
    if (last) x.fila.push({ i: x.proximo++, audio: last })
    await new Promise<void>((ok) => {
      x.aoFicarOciosa = ok
      pump(x)
    })
    if (s.current !== x) return
    s.current = null
    setState('parado')
    const text = mergeSaid(x.ditos)
    if (text) callback.current.aoAcabar(text)
    if (x.erro) callback.current.aoErro(x.erro)
    else if (!text) callback.current.aoErro(x.recebeuSom ? withoutSpeech() : withoutSound())
  }

  const cancel = () => {
    toClock()
    s.current?.fecha()
    s.current = null
    setState('parado')
  }

  return { estado: state, decorrido: elapsed, comeca: start, termina: finish, cancela: cancel }
}
