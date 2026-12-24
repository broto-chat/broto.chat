import { translate } from '@broto/tipos'

export const TAXA_DITADO = 16000

export function codificaWav(amostras: Float32Array, taxa: number): Uint8Array<ArrayBuffer> {
  const dados = amostras.length * 2
  const v = new DataView(new ArrayBuffer(44 + dados))
  const tag = (i: number, t: string) => {
    for (let k = 0; k < 4; k++) v.setUint8(i + k, t.charCodeAt(k))
  }
  tag(0, 'RIFF')
  v.setUint32(4, 36 + dados, true)
  tag(8, 'WAVE')
  tag(12, 'fmt ')
  v.setUint32(16, 16, true)
  v.setUint16(20, 1, true)
  v.setUint16(22, 1, true)
  v.setUint32(24, taxa, true)
  v.setUint32(28, taxa * 2, true)
  v.setUint16(32, 2, true)
  v.setUint16(34, 16, true)
  tag(36, 'data')
  v.setUint32(40, dados, true)
  for (let i = 0; i < amostras.length; i++) {
    const x = Math.max(-1, Math.min(1, amostras[i] ?? 0))
    v.setInt16(44 + i * 2, x < 0 ? x * 32768 : x * 32767, true)
  }
  return new Uint8Array(v.buffer)
}

export async function paraWav(audio: Blob): Promise<Uint8Array<ArrayBuffer>> {
  const bruto = await audio.arrayBuffer()
  const decodificado = await new OfflineAudioContext(1, 1, TAXA_DITADO).decodeAudioData(bruto).catch(() => {
    throw new Error(translate('ui.audio.unreadable'))
  })
  const ctx = new OfflineAudioContext(
    1,
    Math.max(1, Math.ceil(decodificado.duration * TAXA_DITADO)),
    TAXA_DITADO,
  )
  const fonte = ctx.createBufferSource()
  fonte.buffer = decodificado
  fonte.connect(ctx.destination)
  fonte.start()
  const r = await ctx.startRendering()
  return codificaWav(r.getChannelData(0), TAXA_DITADO)
}

export function insereDitado(
  texto: string,
  ditado: string,
  inicio = texto.length,
  fim = inicio,
): { texto: string; cursor: number } {
  const dito = ditado.trim()
  if (!dito) return { texto, cursor: fim }
  const antes = texto.slice(0, inicio)
  const depois = texto.slice(fim)
  const abre = antes && !/\s$/.test(antes) ? ' ' : ''
  const fecha = depois && !/^[\s.,;:!?)]/.test(depois) ? ' ' : ''
  const meio = `${abre}${dito}${fecha}`
  return { texto: `${antes}${meio}${depois}`, cursor: antes.length + meio.length }
}

export const juntaDitos = (ditos: readonly string[]) =>
  ditos
    .map((d) => d.trim())
    .filter(Boolean)
    .join(' ')

export class Reamostrador {
  private resto = new Float32Array(0)
  private base = 0
  private feitos = 0

  constructor(
    private readonly de: number,
    private readonly para = TAXA_DITADO,
  ) {}

  empurra(entrada: Float32Array): Float32Array {
    if (this.de === this.para) return entrada.slice()
    const x = new Float32Array(this.resto.length + entrada.length)
    x.set(this.resto)
    x.set(entrada, this.resto.length)
    const ate = (i: number) => Math.floor((i * this.de) / this.para)
    const saida: number[] = []
    while (ate(this.feitos + 1) <= this.base + x.length) {
      const a = ate(this.feitos) - this.base
      const b = Math.max(a + 1, ate(this.feitos + 1) - this.base)
      let s = 0
      for (let k = a; k < b; k++) s += x[k] ?? 0
      saida.push(s / (b - a))
      this.feitos++
    }
    const corte = ate(this.feitos)
    this.resto = x.slice(corte - this.base)
    this.base = corte
    return Float32Array.from(saida)
  }
}

const QUADRO = (TAXA_DITADO * 30) / 1000

export interface OpcoesFatiador {
  pausaMs?: number
  maximoMs?: number
  antesMs?: number
  minimoMs?: number
  alvoMs?: number
}

export function pausaParaFechar(quadros: number, pausa: number, minimo: number, alvo: number): number {
  if (alvo <= 0) return pausa
  if (quadros < minimo) return Math.max(pausa * 3, Math.round(1500 / 30))
  const t = Math.min(1, (quadros - minimo) / Math.max(1, alvo - minimo))
  return Math.max(4, Math.round(pausa * 2 - t * pausa * 1.5))
}

export class Fatiador {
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

  constructor(o: OpcoesFatiador = {}) {
    this.pausa = Math.round((o.pausaMs ?? 700) / 30)
    this.maximo = Math.round((o.maximoMs ?? 20_000) / 30)
    this.antes = Math.round((o.antesMs ?? 300) / 30)
    this.minimo = Math.round((o.minimoMs ?? 0) / 30)
    this.alvo = Math.round((o.alvoMs ?? 0) / 30)
  }

  empurra(amostras: Float32Array): Float32Array[] {
    return this.empurraComPosicao(amostras).map((t) => t.audio)
  }

  empurraComPosicao(amostras: Float32Array): { audio: Float32Array; inicio: number }[] {
    const x = new Float32Array(this.sobra.length + amostras.length)
    x.set(this.sobra)
    x.set(amostras, this.sobra.length)
    const prontos: { audio: Float32Array; inicio: number }[] = []
    let i = 0
    for (; i + QUADRO <= x.length; i += QUADRO) {
      const t = this.quadro(x.slice(i, i + QUADRO))
      if (t) prontos.push(t)
    }
    this.sobra = x.slice(i)
    return prontos
  }

  aberto(): Float32Array | null {
    return this.falados >= 3 ? junta(this.quadros) : null
  }

  fecha(): Float32Array | null {
    return this.fechaComPosicao()?.audio ?? null
  }

  fechaComPosicao(): { audio: Float32Array; inicio: number } | null {
    const audio = this.aberto()
    const t = audio ? { audio, inicio: this.base } : null
    this.base += this.quadros.length * QUADRO
    this.quadros = []
    this.energias = []
    this.falados = 0
    this.quietos = 0
    this.sobra = new Float32Array(0)
    return t
  }

  private quadro(q: Float32Array): { audio: Float32Array; inicio: number } | null {
    let s = 0
    for (const v of q) s += v * v
    const e = Math.sqrt(s / q.length)
    this.ruido = e < this.ruido ? e : this.ruido + (e - this.ruido) * 0.001
    const fala = e > Math.max(this.ruido * 3, 0.004)
    this.quadros.push(q)
    this.energias.push(e)
    if (fala) {
      this.falados++
      this.quietos = 0
    } else this.quietos++

    if (this.falados < 3) {
      if (!fala && this.quietos > this.antes) this.falados = 0
      if (this.quadros.length > this.antes) {
        this.base += (this.quadros.length - this.antes) * QUADRO
        this.quadros.splice(0, this.quadros.length - this.antes)
        this.energias.splice(0, this.energias.length - this.antes)
      }
      return null
    }
    if (
      this.quietos >= pausaParaFechar(this.quadros.length - this.quietos, this.pausa, this.minimo, this.alvo)
    ) {
      const fim = this.quadros.length - this.quietos + Math.min(this.quietos, 7)
      const t = { audio: junta(this.quadros.slice(0, fim)), inicio: this.base }
      this.recomeca(this.quadros.length)
      return t
    }
    if (this.quadros.length >= this.maximo) {
      const de = Math.max(1, this.quadros.length - Math.round(5000 / 30))
      let corte = de
      for (let k = de; k < this.energias.length; k++)
        if ((this.energias[k] ?? 0) < (this.energias[corte] ?? 0)) corte = k
      const t = { audio: junta(this.quadros.slice(0, corte)), inicio: this.base }
      this.recomeca(corte)
      return t
    }
    return null
  }

  private recomeca(ate: number) {
    this.base += ate * QUADRO
    this.quadros = this.quadros.slice(ate)
    this.energias = this.energias.slice(ate)
    this.quietos = 0
    let falados = 0
    for (const e of this.energias) if (e > Math.max(this.ruido * 3, 0.004)) falados++
    this.falados = falados
  }
}

function junta(partes: Float32Array[]): Float32Array {
  const r = new Float32Array(partes.reduce((n, p) => n + p.length, 0))
  let i = 0
  for (const p of partes) {
    r.set(p, i)
    i += p.length
  }
  return r
}
