import { translate } from '@broto/types'

export const DICTATION_RATE = 16000

export function encodeWav(samples: Float32Array, rate: number): Uint8Array<ArrayBuffer> {
  const data = samples.length * 2
  const v = new DataView(new ArrayBuffer(44 + data))
  const tag = (i: number, t: string) => {
    for (let k = 0; k < 4; k++) v.setUint8(i + k, t.charCodeAt(k))
  }
  tag(0, 'RIFF')
  v.setUint32(4, 36 + data, true)
  tag(8, 'WAVE')
  tag(12, 'fmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, rate, true)
  v.setUint32(28, rate * 2, true)
  v.setUint16(32, 2, true)
  v.setUint16(34, 16, true)
  tag(36, 'data')
  v.setUint32(40, data, true)
  for (let i = 0; i < samples.length; i++) {
    const x = Math.max(-1, Math.min(1, samples[i] ?? 0))
    v.setInt16(44 + i * 2, x < 0 ? x * 32768 : x * 32767, true)
  }
  return new Uint8Array(v.buffer)
}

export async function toWav(audio: Blob): Promise<Uint8Array<ArrayBuffer>> {
  const raw = await audio.arrayBuffer()
  const decoded = await new OfflineAudioContext(1, 1, DICTATION_RATE).decodeAudioData(raw).catch(() => {
    throw new Error(translate('ui.audio.unreadable'))
  })
  const ctx = new OfflineAudioContext(
    1,
    Math.max(1, Math.ceil(decoded.duration * DICTATION_RATE)),
    DICTATION_RATE,
  )
  const source = ctx.createBufferSource()
  source.buffer = decoded
  source.connect(ctx.destination)
  source.start()
  const r = await ctx.startRendering()
  return encodeWav(r.getChannelData(0), DICTATION_RATE)
}

export function insertDictation(
  text: string,
  dictation: string,
  start = text.length,
  end = start,
): { texto: string; cursor: number } {
  const spoken = dictation.trim()
  if (!spoken) return { texto: text, cursor: end }
  const before = text.slice(0, start)
  const after = text.slice(end)
  const doOpen = before && !/\s$/.test(before) ? ' ' : ''
  const close = after && !/^[\s.,;:!?)]/.test(after) ? ' ' : ''
  const middle = `${doOpen}${spoken}${close}`
  return { texto: `${before}${middle}${after}`, cursor: before.length + middle.length }
}

export const mergeSaid = (said: readonly string[]) =>
  said
    .map((d) => d.trim())
    .filter(Boolean)
    .join(' ')

export class Resampler {
  private resto = new Float32Array(0)
  private base = 0
  private feitos = 0

  constructor(
    private readonly de: number,
    private readonly para = DICTATION_RATE,
  ) {}

  push(input: Float32Array): Float32Array {
    if (this.de === this.para) return input.slice()
    const x = new Float32Array(this.resto.length + input.length)
    x.set(this.resto)
    x.set(input, this.resto.length)
    const until = (i: number) => Math.floor((i * this.de) / this.para)
    const output: number[] = []
    while (until(this.feitos + 1) <= this.base + x.length) {
      const a = until(this.feitos) - this.base
      const b = Math.max(a + 1, until(this.feitos + 1) - this.base)
      let s = 0
      for (let k = a; k < b; k++) s += x[k] ?? 0
      output.push(s / (b - a))
      this.feitos++
    }
    const cut = until(this.feitos)
    this.resto = x.slice(cut - this.base)
    this.base = cut
    return Float32Array.from(output)
  }
}

const BOARD = (DICTATION_RATE * 30) / 1000

export interface SlicerOptions {
  pausaMs?: number
  maximoMs?: number
  antesMs?: number
  minimoMs?: number
  alvoMs?: number
}

export function pauseForClose(boards: number, pause: number, minimum: number, target: number): number {
  if (target <= 0) return pause
  if (boards < minimum) return Math.max(pause * 3, Math.round(1500 / 30))
  const t = Math.min(1, (boards - minimum) / Math.max(1, target - minimum))
  return Math.max(4, Math.round(pause * 2 - t * pause * 1.5))
}

export class Slicer {
  private readonly pausa: number
  private readonly maximo: number
  private readonly antes: number
  private readonly minimo: number
  private readonly alvo: number
  private quadros: Float32Array[] = []
  private base = 0
  private energias: number[] = []
  private sobra = new Float32Array(0)
  private falados = 0
  private quietos = 0
  private ruido = 0.003

  constructor(o: SlicerOptions = {}) {
    this.pausa = Math.round((o.pausaMs ?? 700) / 30)
    this.maximo = Math.round((o.maximoMs ?? 20_000) / 30)
    this.antes = Math.round((o.antesMs ?? 300) / 30)
    this.minimo = Math.round((o.minimoMs ?? 0) / 30)
    this.alvo = Math.round((o.alvoMs ?? 0) / 30)
  }

  push(samples: Float32Array): Float32Array[] {
    return this.pushWithPosition(samples).map((t) => t.audio)
  }

  pushWithPosition(samples: Float32Array): { audio: Float32Array; inicio: number }[] {
    const x = new Float32Array(this.sobra.length + samples.length)
    x.set(this.sobra)
    x.set(samples, this.sobra.length)
    const ready: { audio: Float32Array; inicio: number }[] = []
    let i = 0
    for (; i + BOARD <= x.length; i += BOARD) {
      const t = this.board(x.slice(i, i + BOARD))
      if (t) ready.push(t)
    }
    this.sobra = x.slice(i)
    return ready
  }

  open(): Float32Array | null {
    return this.falados >= 3 ? merge(this.quadros) : null
  }

  close(): Float32Array | null {
    return this.closeWithPosition()?.audio ?? null
  }

  closeWithPosition(): { audio: Float32Array; inicio: number } | null {
    const audio = this.open()
    const t = audio ? { audio, inicio: this.base } : null
    this.base += this.quadros.length * BOARD
    this.quadros = []
    this.energias = []
    this.falados = 0
    this.quietos = 0
    this.sobra = new Float32Array(0)
    return t
  }

  private board(q: Float32Array): { audio: Float32Array; inicio: number } | null {
    let s = 0
    for (const v of q) s += v * v
    const e = Math.sqrt(s / q.length)
    this.ruido = e < this.ruido ? e : this.ruido + (e - this.ruido) * 0.001
    const speech = e > Math.max(this.ruido * 3, 0.004)
    this.quadros.push(q)
    this.energias.push(e)
    if (speech) {
      this.falados++
      this.quietos = 0
    } else this.quietos++

    if (this.falados < 3) {
      if (!speech && this.quietos > this.antes) this.falados = 0
      if (this.quadros.length > this.antes) {
        this.base += (this.quadros.length - this.antes) * BOARD
        this.quadros.splice(0, this.quadros.length - this.antes)
        this.energias.splice(0, this.energias.length - this.antes)
      }
      return null
    }
    if (
      this.quietos >= pauseForClose(this.quadros.length - this.quietos, this.pausa, this.minimo, this.alvo)
    ) {
      const end = this.quadros.length - this.quietos + Math.min(this.quietos, 7)
      const t = { audio: merge(this.quadros.slice(0, end)), inicio: this.base }
      this.restart(this.quadros.length)
      return t
    }
    if (this.quadros.length >= this.maximo) {
      const from = Math.max(1, this.quadros.length - Math.round(5000 / 30))
      let cut = from
      for (let k = from; k < this.energias.length; k++)
        if ((this.energias[k] ?? 0) < (this.energias[cut] ?? 0)) cut = k
      const t = { audio: merge(this.quadros.slice(0, cut)), inicio: this.base }
      this.restart(cut)
      return t
    }
    return null
  }

  private restart(until: number) {
    this.base += until * BOARD
    this.quadros = this.quadros.slice(until)
    this.energias = this.energias.slice(until)
    this.quietos = 0
    let spoken = 0
    for (const e of this.energias) if (e > Math.max(this.ruido * 3, 0.004)) spoken++
    this.falados = spoken
  }
}

function merge(parts: Float32Array[]): Float32Array {
  const r = new Float32Array(parts.reduce((n, p) => n + p.length, 0))
  let i = 0
  for (const p of parts) {
    r.set(p, i)
    i += p.length
  }
  return r
}
