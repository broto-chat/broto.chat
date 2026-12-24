import { DICTATION_RATE, encodeWav, Resampler, Slicer } from '../../../primitives/dictation'
import { phrasesForSpeak } from './phrases'

export type VoiceState = 'preparando' | 'ouvindo' | 'entendendo' | 'pensando' | 'falando' | 'parada'
export type VoiceMode = 'maos-livres' | 'segurar'

export interface Touch {
  terminou: Promise<void>
  pausa(): void
  retoma(): void
  para(): void
}

export interface VoicePieces {
  abreMicrofone: (receive: (samples: Float32Array, rate: number) => void) => Promise<() => void>
  dita: (wav: Uint8Array<ArrayBuffer>) => Promise<string>
  envia: (text: string) => Promise<void>
  fala: ((text: string, quick: boolean) => Promise<Blob>) | null
  toca: (audio: Blob) => Touch
  aoMudar: (state: VoiceState) => void
  aoNivel?: (level: number) => void
  aoErro: (message: string) => void
}

const TIME_PAUSE_MS = 1500
const BLOCKS_FOR_INTERRUPT = 3

export class VoiceSession {
  private estado: VoiceState = 'preparando'
  private fecha: (() => void) | null = null
  private readonly fatiador = new Slicer({ pausaMs: TIME_PAUSE_MS, antesMs: 300, maximoMs: 60_000 })
  private reamostrador: Resampler | null = null
  private ruido = 0.003
  private altos = 0
  private interrompida = false
  private segurando = false
  private fila: string[] = []
  private proximo: Promise<Blob> | null = null
  private toque: Touch | null = null
  private faladas = new Set<string>()
  private esperando = false
  private ativa = true
  private readonly comecouEm = Date.now()

  constructor(
    private readonly p: VoicePieces,
    public modo: VoiceMode = 'maos-livres',
  ) {}

  get agora() {
    return this.estado
  }

  private change(e: VoiceState) {
    if (this.estado === e) return
    this.estado = e
    this.p.aoMudar(e)
  }

  async start() {
    try {
      this.fecha = await this.p.abreMicrofone((a, t) => this.receive(a, t))
      if (!this.ativa) return this.fecha()
      this.change('ouvindo')
    } catch (e) {
      this.p.aoErro((e as Error).message)
      this.encerra()
    }
  }

  encerra() {
    this.ativa = false
    this.fecha?.()
    this.fecha = null
    this.silenceEverything()
    this.change('parada')
  }

  holdToSpeak() {
    if (this.modo !== 'segurar' || this.segurando) return
    this.segurando = true
    this.fatiador.close()
    if (this.estado === 'falando') this.speechPause()
    this.change('ouvindo')
  }

  releaseToSpeak() {
    if (!this.segurando) return
    this.segurando = false
    const audio = this.fatiador.close()
    if (audio && audio.length > DICTATION_RATE * 0.3) void this.understand(audio)
    else if (this.interrompida) this.resumeSpeech()
  }

  silenceEverything() {
    this.fila = []
    this.proximo = null
    this.toque?.para()
    this.toque = null
    this.interrompida = false
    if (this.estado === 'falando') this.change('ouvindo')
  }

  receiveResponse(id: string, text: string, createdIn: number) {
    if (!this.ativa || this.faladas.has(id) || createdIn < this.comecouEm - 60_000) return
    this.faladas.add(id)
    this.esperando = false
    if (!this.p.fala) {
      if (this.estado === 'pensando') this.change('ouvindo')
      return
    }
    this.fila.push(...phrasesForSpeak(text))
    if (!this.toque) void this.nextSpeech(true)
  }

  private receive(raw: Float32Array, rate: number) {
    if (!this.ativa) return
    this.reamostrador ??= new Resampler(rate)
    const sound = this.reamostrador.push(raw)
    let sum = 0
    for (const v of sound) sum += v * v
    const level = sound.length ? Math.sqrt(sum / sound.length) : 0
    this.ruido = level < this.ruido ? level : this.ruido + (level - this.ruido) * 0.002
    this.p.aoNivel?.(Math.min(1, level / 0.12))
    const slices = this.fatiador.push(sound)
    if (this.estado === 'falando' && !this.interrompida) {
      this.altos = level > Math.max(0.02, this.ruido * 5) ? this.altos + 1 : 0
      if (this.modo === 'maos-livres' && this.altos >= BLOCKS_FOR_INTERRUPT) this.speechPause()
      return
    }
    if (this.modo === 'segurar') return
    for (const audio of slices) void this.understand(audio)
  }

  private async understand(audio: Float32Array) {
    this.change('entendendo')
    let text = ''
    try {
      text = (await this.p.dita(encodeWav(audio, DICTATION_RATE))).trim()
    } catch (e) {
      this.p.aoErro((e as Error).message)
    }
    if (!this.ativa) return
    if (!text) {
      if (this.interrompida) return this.resumeSpeech()
      return this.change(this.esperando ? 'pensando' : 'ouvindo')
    }
    this.silenceEverything()
    this.esperando = true
    this.change('pensando')
    try {
      await this.p.envia(text)
    } catch (e) {
      this.p.aoErro((e as Error).message)
      this.esperando = false
      this.change('ouvindo')
    }
  }

  private speechPause() {
    this.interrompida = true
    this.altos = 0
    this.toque?.pausa()
    this.change('ouvindo')
  }

  private resumeSpeech() {
    this.interrompida = false
    if (!this.toque) return void this.nextSpeech(false)
    this.toque.retoma()
    this.change('falando')
  }

  private request(text: string, quick: boolean): Promise<Blob> {
    const speech = this.p.fala as NonNullable<VoicePieces['fala']>
    const p = speech(text, quick)
    p.catch(() => {})
    return p
  }

  private async nextSpeech(first: boolean) {
    const text = this.fila.shift()
    if (!text || !this.ativa) {
      this.toque = null
      if (this.ativa && !this.interrompida && this.estado !== 'entendendo') this.change('ouvindo')
      return
    }
    const current = this.proximo ?? this.request(text, first)
    this.proximo = null
    let audio: Blob
    try {
      audio = await current
    } catch (e) {
      this.p.aoErro((e as Error).message)
      this.silenceEverything()
      return
    }
    if (!this.ativa) return
    const next = this.fila[0]
    if (next) this.proximo = this.request(next, false)
    const touch = this.p.toca(audio)
    this.toque = touch
    if (!this.interrompida) this.change('falando')
    await touch.terminou
    if (this.toque !== touch) return
    this.toque = null
    void this.nextSpeech(false)
  }
}
