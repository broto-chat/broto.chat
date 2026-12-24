import { createHash } from 'node:crypto'
import { existsSync, statSync } from 'node:fs'
import { mkdir, open, rename, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { arch, availableParallelism, platform } from 'node:os'
import { join } from 'node:path'
import {
  LOCAL_SPEECH_MODEL,
  LOCAL_VOICE_MODELS,
  type LocalSpeechCatalog,
  type LocalSpeechModel,
  type LocalVoiceCatalog,
  type LocalVoiceModel,
  type VoiceModelState,
} from '@broto/tipos'
import { Falha } from './falha'

type ModeloLocal = LocalVoiceModel | LocalSpeechModel

const VERSAO_SHERPA = '2.0.4'

const PACOTES_SHERPA: Record<string, { sha512: string; bytes: number }> = {
  'darwin-arm64': {
    sha512: 's4NckU2HXB+cdWVELMnSGcTEzPUXB4lHGipESIuCWnUdsLWE68YmGuxczykgaWqci5uHFp2Szd19YRcjsSAv4Q==',
    bytes: 36_968_201,
  },
  'darwin-x64': {
    sha512: '5xy7EAeHETMxumpvH9XVNCu6ObK9SuSdqgYUoU73Ov3POAh7VM0axUGjPrfenRrdfkoomcs2jaTg48NvHama1Q==',
    bytes: 40_578_989,
  },
  'linux-x64': {
    sha512: 'jN2ZD8zg7WNLJtE9+qBytyQ6okyppEEfnjOZYE2dRQL1fLlfCwpA94y2W1RoF99dI6KxYHanvWILIqs0jsRSBQ==',
    bytes: 36_196_172,
  },
  'linux-arm64': {
    sha512: 'iou2bxfwlEhQ+mx5D44dBL3RtpkZGdPmpFUrNEy2wORZRVJHZKSI4o+GyafWw/IkCpRF9eCGGZtFM0K1Nx6eMA==',
    bytes: 42_987_615,
  },
  'win-x64': {
    sha512: 'Lf1A2KpglbuiGpGDZYmZmsCmo52VzpKJD/3UU2ZGbva1vx2SdrOy6regSTJEJ5+qLS+eyJTYZ6O78gwWNFPR3g==',
    bytes: 24_531_005,
  },
  'win-arm64': {
    sha512: 'kYLuNMj2Gl+smZhqwrxeVa1t+TyM4Q/flcQ05aAWgt9xZp82augzRZCOozrROZ+Ez/z4teI1d92KmNp5tB/lww==',
    bytes: 24_467_521,
  },
}

export function plataformaSherpa(p: string = platform(), a: string = arch()): string | null {
  const nome = `${p === 'win32' ? 'win' : p}-${a}`
  return PACOTES_SHERPA[nome] ? nome : null
}

export function lePcm(wav: Uint8Array): { amostras: Float32Array; taxa: number } | null {
  if (wav.length < 44) return null
  const v = new DataView(wav.buffer, wav.byteOffset, wav.byteLength)
  const tag = (i: number) =>
    String.fromCharCode(wav[i] ?? 0, wav[i + 1] ?? 0, wav[i + 2] ?? 0, wav[i + 3] ?? 0)
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null
  let canais = 0
  let taxa = 0
  let bits = 0
  let formato = 0
  for (let i = 12; i + 8 <= wav.length; ) {
    const id = tag(i)
    const tamanho = v.getUint32(i + 4, true)
    const inicio = i + 8
    if (id === 'fmt ' && inicio + 16 <= wav.length) {
      formato = v.getUint16(inicio, true)
      canais = v.getUint16(inicio + 2, true)
      taxa = v.getUint32(inicio + 4, true)
      bits = v.getUint16(inicio + 14, true)
    } else if (id === 'data') {
      if (formato !== 1 || bits !== 16 || canais < 1 || !taxa) return null
      const fim = Math.min(wav.length, inicio + tamanho)
      const quadros = Math.floor((fim - inicio) / (2 * canais))
      const amostras = new Float32Array(quadros)
      for (let q = 0; q < quadros; q++) {
        let soma = 0
        for (let c = 0; c < canais; c++) soma += v.getInt16(inicio + (q * canais + c) * 2, true)
        amostras[q] = soma / canais / 32768
      }
      return { amostras, taxa }
    }
    i = inicio + tamanho + (tamanho % 2)
  }
  return null
}

export interface AddonSherpa {
  createOfflineRecognizerAsync(config: unknown): Promise<unknown>
  createOfflineStream(reconhecedor: unknown): unknown
  acceptWaveformOffline(fluxo: unknown, onda: { samples: Float32Array; sampleRate: number }): void
  decodeOfflineStreamAsync(reconhecedor: unknown, fluxo: unknown): Promise<string>
  createOfflineTtsAsync?(config: unknown): Promise<unknown>
  getOfflineTtsSampleRate?(tts: unknown): number
  offlineTtsGenerateAsyncWithConfig?(
    tts: unknown,
    pedido: unknown,
  ): Promise<{ samples: Float32Array; sampleRate: number }>
}

export interface OpcoesVozLocal {
  dataDir: string
  busca?: typeof fetch
  carregaAddon?: (caminho: string) => AddonSherpa
  extrai?: (tgz: string, destino: string) => Promise<void>
  ociosoMs?: number
  plataforma?: string | null
  catalogo?: LocalVoiceCatalog[]
  catalogoFala?: LocalSpeechCatalog
  pacote?: { sha512: string; bytes: number }
  log?: { warn: (msg: string, dados?: Record<string, unknown>) => void }
}

const extraiComTar = async (tgz: string, destino: string) => {
  const p = Bun.spawn(['tar', '-xzf', tgz, '-C', destino], { stdout: 'ignore', stderr: 'pipe' })
  if ((await p.exited) !== 0)
    throw new Falha('could not open the package: {reason}', {
      reason: (await new Response(p.stderr).text()).trim(),
    })
}

const carregaComRequire = (caminho: string) => createRequire(import.meta.url)(caminho) as AddonSherpa

export class VozLocal {
  private readonly busca: typeof fetch
  private readonly carregaAddon: (caminho: string) => AddonSherpa
  private readonly extrai: (tgz: string, destino: string) => Promise<void>
  private readonly ociosoMs: number
  private readonly plataforma: string | null
  private readonly baixando = new Map<ModeloLocal, { feitos: number; total: number }>()
  private readonly erros = new Map<ModeloLocal, string>()
  private falante: Promise<unknown> | null = null
  private relogioFala: ReturnType<typeof setTimeout> | null = null
  private addon: AddonSherpa | null = null
  private carregado: { id: LocalVoiceModel; reconhecedor: Promise<unknown> } | null = null
  private fila: Promise<unknown> = Promise.resolve()
  private relogio: ReturnType<typeof setTimeout> | null = null

  constructor(private readonly o: OpcoesVozLocal) {
    this.busca = o.busca ?? fetch
    this.carregaAddon = o.carregaAddon ?? carregaComRequire
    this.extrai = o.extrai ?? extraiComTar
    this.ociosoMs = o.ociosoMs ?? 10 * 60_000
    this.plataforma = o.plataforma === undefined ? plataformaSherpa() : o.plataforma
  }

  get modelos(): LocalVoiceModel[] {
    return (this.o.catalogo ?? LOCAL_VOICE_MODELS).map((m) => m.id)
  }

  get disponivel() {
    return this.plataforma !== null
  }

  private pastaRuntime() {
    return join(this.o.dataDir, 'voz', 'runtime', `sherpa-${VERSAO_SHERPA}-${this.plataforma}`)
  }
  private caminhoAddon() {
    return join(this.pastaRuntime(), 'package', 'sherpa-onnx.node')
  }
  private pastaModelo(id: ModeloLocal) {
    return join(this.o.dataDir, 'voz', 'modelos', id)
  }
  get modeloFala(): LocalSpeechModel {
    return (this.o.catalogoFala ?? LOCAL_SPEECH_MODEL).id
  }
  private catalogo(id: ModeloLocal): LocalVoiceCatalog | LocalSpeechCatalog {
    const fala = this.o.catalogoFala ?? LOCAL_SPEECH_MODEL
    const m = id === fala.id ? fala : (this.o.catalogo ?? LOCAL_VOICE_MODELS).find((x) => x.id === id)
    if (!m) throw new Falha('Unknown voice model.')
    return m
  }
  private arquivoPronto(caminho: string, bytes: number) {
    try {
      return statSync(caminho).size === bytes
    } catch {
      return false
    }
  }
  private runtimePronto() {
    return existsSync(this.caminhoAddon())
  }
  private modeloPronto(id: ModeloLocal) {
    const m = this.catalogo(id)
    return m.arquivos.every((a) => this.arquivoPronto(join(this.pastaModelo(id), a.nome), a.bytes))
  }

  situacao(id: ModeloLocal): VoiceModelState {
    const b = this.baixando.get(id)
    if (b) return { estado: 'baixando', feitos: b.feitos, total: b.total }
    const erro = this.erros.get(id)
    if (erro) return { estado: 'erro', motivo: erro }
    return this.disponivel && this.runtimePronto() && this.modeloPronto(id)
      ? { estado: 'pronto' }
      : { estado: 'ausente' }
  }

  pronto(id: ModeloLocal) {
    return this.situacao(id).estado === 'pronto'
  }

  baixa(id: ModeloLocal) {
    if (!this.disponivel) throw new Falha('This server does not run local voice models.')
    if (this.baixando.has(id) || this.pronto(id)) return
    this.erros.delete(id)
    const m = this.catalogo(id)
    const pasta = this.pastaModelo(id)
    const faltam = m.arquivos.filter((a) => !this.arquivoPronto(join(pasta, a.nome), a.bytes))
    const pacote =
      this.o.pacote ?? (PACOTES_SHERPA[this.plataforma as string] as { sha512: string; bytes: number })
    const semRuntime = !this.runtimePronto()
    const total = faltam.reduce((s, a) => s + a.bytes, 0) + (semRuntime ? pacote.bytes : 0)
    const progresso = { feitos: 0, total }
    this.baixando.set(id, progresso)
    void (async () => {
      try {
        if (semRuntime) await this.baixaRuntime(pacote.sha512, pacote.bytes, progresso)
        await mkdir(pasta, { recursive: true })
        for (const a of faltam) {
          const url = `https://huggingface.co/${m.repositorio}/resolve/${m.revisao}/${a.nome}`
          await this.baixaArquivo(url, join(pasta, a.nome), 'sha256', a.sha256, 'hex', progresso, a.bytes)
        }
      } catch (e) {
        this.erros.set(id, (e as Error).message)
        this.o.log?.warn('voice model download failed', { modelo: id, erro: String(e) })
      } finally {
        this.baixando.delete(id)
      }
    })()
  }

  private async baixaRuntime(sha512: string, bytes: number, progresso: { feitos: number; total: number }) {
    const pasta = this.pastaRuntime()
    const nome = `sherpa-onnx-${this.plataforma}`
    const tgz = `${pasta}.tgz`
    await mkdir(join(pasta, '..'), { recursive: true })
    await this.baixaArquivo(
      `https://registry.npmjs.org/${nome}/-/${nome}-${VERSAO_SHERPA}.tgz`,
      tgz,
      'sha512',
      sha512,
      'base64',
      progresso,
      bytes,
    )
    const parcial = `${pasta}.parcial`
    await rm(parcial, { recursive: true, force: true })
    await mkdir(parcial, { recursive: true })
    try {
      await this.extrai(tgz, parcial)
      await rm(pasta, { recursive: true, force: true })
      await rename(parcial, pasta)
    } finally {
      await rm(tgz, { force: true })
      await rm(parcial, { recursive: true, force: true })
    }
  }

  private async baixaArquivo(
    url: string,
    destino: string,
    algoritmo: 'sha256' | 'sha512',
    esperado: string,
    formato: 'hex' | 'base64',
    progresso: { feitos: number; total: number },
    estimado: number,
  ) {
    const parcial = `${destino}.parcial`
    const r = await this.busca(url, { redirect: 'follow' })
    if (!r.ok || !r.body) throw new Falha('the download answered {status}', { status: r.status })
    const real = Number(r.headers.get('content-length'))
    if (real > 0) progresso.total += real - estimado
    const hash = createHash(algoritmo)
    const f = await open(parcial, 'w', 0o600)
    try {
      const leitor = r.body.getReader()
      for (;;) {
        const { done, value } = await leitor.read()
        if (done) break
        hash.update(value)
        await f.write(value)
        progresso.feitos += value.length
      }
    } catch (e) {
      throw new Falha('the download stopped halfway: {reason}', { reason: e as Error })
    } finally {
      await f.close()
    }
    if (hash.digest(formato) !== esperado) {
      await rm(parcial, { force: true })
      throw new Falha('The downloaded file does not match. Try again.')
    }
    await rename(parcial, destino)
  }

  async apaga(id: ModeloLocal) {
    if (this.baixando.has(id)) throw new Falha('Wait for the download to finish.')
    if (this.carregado?.id === id) this.solta()
    if (id === this.modeloFala) this.soltaFala()
    this.erros.delete(id)
    await rm(this.pastaModelo(id), { recursive: true, force: true })
  }

  private solta() {
    this.carregado = null
    if (this.relogio) clearTimeout(this.relogio)
    this.relogio = null
  }

  private reconhecedor(id: LocalVoiceModel): Promise<unknown> {
    if (this.carregado?.id === id) return this.carregado.reconhecedor
    this.addon ??= this.carregaAddon(this.caminhoAddon())
    const addon = this.addon
    const m = this.catalogo(id) as LocalVoiceCatalog
    const arq = (n: string) => join(this.pastaModelo(id), n)
    const [a, b, c, d] = m.arquivos.map((x) => arq(x.nome)) as [string, string, string, string]
    const comum = { numThreads: Math.min(4, availableParallelism()), provider: 'cpu', debug: 0 }
    const modelConfig =
      m.tipo === 'transducer'
        ? {
            ...comum,
            transducer: { encoder: a, decoder: b, joiner: c },
            tokens: d,
            modelType: 'nemo_transducer',
          }
        : { ...comum, whisper: { encoder: a, decoder: b, language: '', task: 'transcribe' }, tokens: c }
    const reconhecedor = addon.createOfflineRecognizerAsync({
      featConfig: { sampleRate: 16000, featureDim: 80 },
      modelConfig,
    })
    this.carregado = { id, reconhecedor }
    reconhecedor.catch(() => {
      if (this.carregado?.reconhecedor === reconhecedor) this.carregado = null
    })
    return reconhecedor
  }

  transcreve(id: LocalVoiceModel, pcm: { amostras: Float32Array; taxa: number }): Promise<string | null> {
    if (!this.pronto(id)) return Promise.reject(new Falha('The voice model has not been downloaded yet.'))
    const vez = this.fila.then(async () => {
      if (this.relogio) clearTimeout(this.relogio)
      try {
        const addon = this.addon ?? this.carregaAddon(this.caminhoAddon())
        this.addon = addon
        const rec = await this.reconhecedor(id)
        const fluxo = addon.createOfflineStream(rec)
        addon.acceptWaveformOffline(fluxo, { samples: pcm.amostras, sampleRate: pcm.taxa })
        const r = JSON.parse(await addon.decodeOfflineStreamAsync(rec, fluxo)) as { text?: string }
        const t = (r.text ?? '').replace(/\s+/g, ' ').trim()
        return t || null
      } finally {
        this.relogio = setTimeout(() => this.solta(), this.ociosoMs)
        this.relogio.unref?.()
      }
    })
    this.fila = vez.catch(() => {})
    return vez
  }

  private soltaFala() {
    this.falante = null
    if (this.relogioFala) clearTimeout(this.relogioFala)
    this.relogioFala = null
  }

  private carregaFalante(addon: AddonSherpa): Promise<unknown> {
    if (this.falante) return this.falante
    if (!addon.createOfflineTtsAsync) throw new Falha('This sherpa-onnx binary cannot speak.')
    const id = this.modeloFala
    const arq = (n: string) => join(this.pastaModelo(id), n)
    const falante = addon.createOfflineTtsAsync({
      model: {
        supertonic: {
          durationPredictor: arq('duration_predictor.int8.onnx'),
          textEncoder: arq('text_encoder.int8.onnx'),
          vectorEstimator: arq('vector_estimator.int8.onnx'),
          vocoder: arq('vocoder.int8.onnx'),
          ttsJson: arq('tts.json'),
          unicodeIndexer: arq('unicode_indexer.bin'),
          voiceStyle: arq('voice.bin'),
        },
        numThreads: Math.min(4, availableParallelism()),
        provider: 'cpu',
        debug: false,
      },
      maxNumSentences: 1,
    })
    this.falante = falante
    falante.catch(() => {
      if (this.falante === falante) this.falante = null
    })
    return falante
  }

  fala(
    texto: string,
    o: { voz: number; velocidade: number; lingua: string; passos: number },
  ): Promise<{ amostras: Float32Array; taxa: number }> {
    if (!this.pronto(this.modeloFala))
      return Promise.reject(new Falha('The spoken voice has not been downloaded yet.'))
    const vez = this.fila.then(async () => {
      if (this.relogioFala) clearTimeout(this.relogioFala)
      try {
        const addon = this.addon ?? this.carregaAddon(this.caminhoAddon())
        this.addon = addon
        const tts = await this.carregaFalante(addon)
        if (!addon.offlineTtsGenerateAsyncWithConfig) throw new Falha('This sherpa-onnx binary cannot speak.')
        const r = await addon.offlineTtsGenerateAsyncWithConfig(tts, {
          text: texto,
          sid: o.voz,
          speed: o.velocidade,
          enableExternalBuffer: false,
          generationConfig: {
            sid: o.voz,
            speed: o.velocidade,
            numSteps: o.passos,
            extra: { lang: o.lingua },
          },
        })
        return { amostras: r.samples, taxa: r.sampleRate }
      } finally {
        this.relogioFala = setTimeout(() => this.soltaFala(), this.ociosoMs)
        this.relogioFala.unref?.()
      }
    })
    this.fila = vez.catch(() => {})
    return vez
  }
}
