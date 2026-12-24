import { DICTATION_RATE, encodeWav, Resampler, Slicer } from '../../../primitivas/dictation'
import { frasesParaFalar } from './frases'

export type EstadoDaVoz = 'preparando' | 'ouvindo' | 'entendendo' | 'pensando' | 'falando' | 'parada'
export type ModoDaVoz = 'maos-livres' | 'segurar'

export interface Toque {
  terminou: Promise<void>
  pausa(): void
  retoma(): void
  para(): void
}

export interface PecasDaVoz {
  abreMicrofone: (recebe: (amostras: Float32Array, taxa: number) => void) => Promise<() => void>
  dita: (wav: Uint8Array<ArrayBuffer>) => Promise<string>
  envia: (texto: string) => Promise<void>
  fala: ((texto: string, rapido: boolean) => Promise<Blob>) | null
  toca: (audio: Blob) => Toque
  aoMudar: (estado: EstadoDaVoz) => void
  aoNivel?: (nivel: number) => void
  aoErro: (mensagem: string) => void
}

const PAUSA_DA_VEZ_MS = 1500
const BLOCOS_PARA_INTERROMPER = 3

export class SessaoDeVoz {
  private estado: EstadoDaVoz = 'preparando'
  private fecha: (() => void) | null = null
  private readonly fatiador = new Slicer({ pausaMs: PAUSA_DA_VEZ_MS, antesMs: 300, maximoMs: 60_000 })
  private reamostrador: Resampler | null = null
  private ruido = 0.003
  private altos = 0
  private interrompida = false
  private segurando = false
  private fila: string[] = []
  private proximo: Promise<Blob> | null = null
  private toque: Toque | null = null
  private faladas = new Set<string>()
  private esperando = false
  private ativa = true
  private readonly comecouEm = Date.now()

  constructor(
    private readonly p: PecasDaVoz,
    public modo: ModoDaVoz = 'maos-livres',
  ) {}

  get agora() {
    return this.estado
  }

  private muda(e: EstadoDaVoz) {
    if (this.estado === e) return
    this.estado = e
    this.p.aoMudar(e)
  }

  async comeca() {
    try {
      this.fecha = await this.p.abreMicrofone((a, t) => this.recebe(a, t))
      if (!this.ativa) return this.fecha()
      this.muda('ouvindo')
    } catch (e) {
      this.p.aoErro((e as Error).message)
      this.encerra()
    }
  }

  encerra() {
    this.ativa = false
    this.fecha?.()
    this.fecha = null
    this.calaTudo()
    this.muda('parada')
  }

  seguraParaFalar() {
    if (this.modo !== 'segurar' || this.segurando) return
    this.segurando = true
    this.fatiador.close()
    if (this.estado === 'falando') this.pausaFala()
    this.muda('ouvindo')
  }

  soltaParaFalar() {
    if (!this.segurando) return
    this.segurando = false
    const audio = this.fatiador.close()
    if (audio && audio.length > DICTATION_RATE * 0.3) void this.entende(audio)
    else if (this.interrompida) this.retomaFala()
  }

  calaTudo() {
    this.fila = []
    this.proximo = null
    this.toque?.para()
    this.toque = null
    this.interrompida = false
    if (this.estado === 'falando') this.muda('ouvindo')
  }

  recebeResposta(id: string, texto: string, criadaEm: number) {
    if (!this.ativa || this.faladas.has(id) || criadaEm < this.comecouEm - 60_000) return
    this.faladas.add(id)
    this.esperando = false
    if (!this.p.fala) {
      if (this.estado === 'pensando') this.muda('ouvindo')
      return
    }
    this.fila.push(...frasesParaFalar(texto))
    if (!this.toque) void this.falaProxima(true)
  }

  private recebe(cru: Float32Array, taxa: number) {
    if (!this.ativa) return
    this.reamostrador ??= new Resampler(taxa)
    const som = this.reamostrador.push(cru)
    let soma = 0
    for (const v of som) soma += v * v
    const nivel = som.length ? Math.sqrt(soma / som.length) : 0
    this.ruido = nivel < this.ruido ? nivel : this.ruido + (nivel - this.ruido) * 0.002
    this.p.aoNivel?.(Math.min(1, nivel / 0.12))
    const fatias = this.fatiador.push(som)
    if (this.estado === 'falando' && !this.interrompida) {
      this.altos = nivel > Math.max(0.02, this.ruido * 5) ? this.altos + 1 : 0
      if (this.modo === 'maos-livres' && this.altos >= BLOCOS_PARA_INTERROMPER) this.pausaFala()
      return
    }
    if (this.modo === 'segurar') return
    for (const audio of fatias) void this.entende(audio)
  }

  private async entende(audio: Float32Array) {
    this.muda('entendendo')
    let texto = ''
    try {
      texto = (await this.p.dita(encodeWav(audio, DICTATION_RATE))).trim()
    } catch (e) {
      this.p.aoErro((e as Error).message)
    }
    if (!this.ativa) return
    if (!texto) {
      if (this.interrompida) return this.retomaFala()
      return this.muda(this.esperando ? 'pensando' : 'ouvindo')
    }
    this.calaTudo()
    this.esperando = true
    this.muda('pensando')
    try {
      await this.p.envia(texto)
    } catch (e) {
      this.p.aoErro((e as Error).message)
      this.esperando = false
      this.muda('ouvindo')
    }
  }

  private pausaFala() {
    this.interrompida = true
    this.altos = 0
    this.toque?.pausa()
    this.muda('ouvindo')
  }

  private retomaFala() {
    this.interrompida = false
    if (!this.toque) return void this.falaProxima(false)
    this.toque.retoma()
    this.muda('falando')
  }

  private pede(texto: string, rapido: boolean): Promise<Blob> {
    const fala = this.p.fala as NonNullable<PecasDaVoz['fala']>
    const p = fala(texto, rapido)
    p.catch(() => {})
    return p
  }

  private async falaProxima(primeira: boolean) {
    const texto = this.fila.shift()
    if (!texto || !this.ativa) {
      this.toque = null
      if (this.ativa && !this.interrompida && this.estado !== 'entendendo') this.muda('ouvindo')
      return
    }
    const atual = this.proximo ?? this.pede(texto, primeira)
    this.proximo = null
    let audio: Blob
    try {
      audio = await atual
    } catch (e) {
      this.p.aoErro((e as Error).message)
      this.calaTudo()
      return
    }
    if (!this.ativa) return
    const seguinte = this.fila[0]
    if (seguinte) this.proximo = this.pede(seguinte, false)
    const toque = this.p.toca(audio)
    this.toque = toque
    if (!this.interrompida) this.muda('falando')
    await toque.terminou
    if (this.toque !== toque) return
    this.toque = null
    void this.falaProxima(false)
  }
}
