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
} from '@broto/types'
import { Failure } from './failure'

type LocalModel = LocalVoiceModel | LocalSpeechModel

const SHERPA_VERSION = '2.0.4'

const SHERPA_PACKAGES: Record<string, { sha512: string; bytes: number }> = {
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
  const name = `${p === 'win32' ? 'win' : p}-${a}`
  return SHERPA_PACKAGES[name] ? name : null
}

export function readPcm(wav: Uint8Array): { amostras: Float32Array; taxa: number } | null {
  if (wav.length < 44) return null
  const v = new DataView(wav.buffer, wav.byteOffset, wav.byteLength)
  const tag = (i: number) =>
    String.fromCharCode(wav[i] ?? 0, wav[i + 1] ?? 0, wav[i + 2] ?? 0, wav[i + 3] ?? 0)
  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null
  let channels = 0
  let rate = 0
  let bits = 0
  let format = 0
  for (let i = 12; i + 8 <= wav.length; ) {
    const id = tag(i)
    const size = v.getUint32(i + 4, true)
    const start = i + 8
    if (id === 'fmt ' && start + 16 <= wav.length) {
      format = v.getUint16(start, true)
      channels = v.getUint16(start + 2, true)
      rate = v.getUint32(start + 4, true)
      bits = v.getUint16(start + 14, true)
    } else if (id === 'data') {
      if (format !== 1 || bits !== 16 || channels < 1 || !rate) return null
      const end = Math.min(wav.length, start + size)
      const boards = Math.floor((end - start) / (2 * channels))
      const samples = new Float32Array(boards)
      for (let q = 0; q < boards; q++) {
        let sum = 0
        for (let c = 0; c < channels; c++) sum += v.getInt16(start + (q * channels + c) * 2, true)
        samples[q] = sum / channels / 32768
      }
      return { amostras: samples, taxa: rate }
    }
    i = start + size + (size % 2)
  }
  return null
}

export interface AddonSherpa {
  createOfflineRecognizerAsync(config: unknown): Promise<unknown>
  createOfflineStream(reconhecedor: unknown): unknown
  acceptWaveformOffline(flow: unknown, onda: { samples: Float32Array; sampleRate: number }): void
  decodeOfflineStreamAsync(reconhecedor: unknown, flow: unknown): Promise<string>
  createOfflineTtsAsync?(config: unknown): Promise<unknown>
  getOfflineTtsSampleRate?(tts: unknown): number
  offlineTtsGenerateAsyncWithConfig?(
    tts: unknown,
    request: unknown,
  ): Promise<{ samples: Float32Array; sampleRate: number }>
}

export interface LocalVoiceOptions {
  dataDir: string
  busca?: typeof fetch
  carregaAddon?: (path: string) => AddonSherpa
  extrai?: (tgz: string, destination: string) => Promise<void>
  ociosoMs?: number
  plataforma?: string | null
  catalogo?: LocalVoiceCatalog[]
  catalogoFala?: LocalSpeechCatalog
  pacote?: { sha512: string; bytes: number }
  log?: { warn: (msg: string, data?: Record<string, unknown>) => void }
}

const extractWithTar = async (tgz: string, destination: string) => {
  const p = Bun.spawn(['tar', '-xzf', tgz, '-C', destination], { stdout: 'ignore', stderr: 'pipe' })
  if ((await p.exited) !== 0)
    throw new Failure('could not open the package: {reason}', {
      reason: (await new Response(p.stderr).text()).trim(),
    })
}

const loadWithRequire = (path: string) => createRequire(import.meta.url)(path) as AddonSherpa

export class LocalVoice {
  private readonly busca: typeof fetch
  private readonly carregaAddon: (path: string) => AddonSherpa
  private readonly extrai: (tgz: string, destination: string) => Promise<void>
  private readonly ociosoMs: number
  private readonly plataforma: string | null
  private readonly baixando = new Map<LocalModel, { feitos: number; total: number }>()
  private readonly erros = new Map<LocalModel, string>()
  private falante: Promise<unknown> | null = null
  private relogioFala: ReturnType<typeof setTimeout> | null = null
  private addon: AddonSherpa | null = null
  private carregado: { id: LocalVoiceModel; reconhecedor: Promise<unknown> } | null = null
  private fila: Promise<unknown> = Promise.resolve()
  private relogio: ReturnType<typeof setTimeout> | null = null

  constructor(private readonly o: LocalVoiceOptions) {
    this.busca = o.busca ?? fetch
    this.carregaAddon = o.carregaAddon ?? loadWithRequire
    this.extrai = o.extrai ?? extractWithTar
    this.ociosoMs = o.ociosoMs ?? 10 * 60_000
    this.plataforma = o.plataforma === undefined ? plataformaSherpa() : o.plataforma
  }

  get modelos(): LocalVoiceModel[] {
    return (this.o.catalogo ?? LOCAL_VOICE_MODELS).map((m) => m.id)
  }

  get disponivel() {
    return this.plataforma !== null
  }

  private runtimeFolder() {
    return join(this.o.dataDir, 'voz', 'runtime', `sherpa-${SHERPA_VERSION}-${this.plataforma}`)
  }
  private addonPath() {
    return join(this.runtimeFolder(), 'package', 'sherpa-onnx.node')
  }
  private modelFolder(id: LocalModel) {
    return join(this.o.dataDir, 'voz', 'modelos', id)
  }
  get modeloFala(): LocalSpeechModel {
    return (this.o.catalogoFala ?? LOCAL_SPEECH_MODEL).id
  }
  private catalog(id: LocalModel): LocalVoiceCatalog | LocalSpeechCatalog {
    const speech = this.o.catalogoFala ?? LOCAL_SPEECH_MODEL
    const m = id === speech.id ? speech : (this.o.catalogo ?? LOCAL_VOICE_MODELS).find((x) => x.id === id)
    if (!m) throw new Failure('Unknown voice model.')
    return m
  }
  private readyFile(path: string, bytes: number) {
    try {
      return statSync(path).size === bytes
    } catch {
      return false
    }
  }
  private readyRuntime() {
    return existsSync(this.addonPath())
  }
  private readyModel(id: LocalModel) {
    const m = this.catalog(id)
    return m.arquivos.every((a) => this.readyFile(join(this.modelFolder(id), a.nome), a.bytes))
  }

  situation(id: LocalModel): VoiceModelState {
    const b = this.baixando.get(id)
    if (b) return { estado: 'baixando', feitos: b.feitos, total: b.total }
    const error = this.erros.get(id)
    if (error) return { estado: 'erro', motivo: error }
    return this.disponivel && this.readyRuntime() && this.readyModel(id)
      ? { estado: 'pronto' }
      : { estado: 'ausente' }
  }

  ready(id: LocalModel) {
    return this.situation(id).estado === 'pronto'
  }

  download(id: LocalModel) {
    if (!this.disponivel) throw new Failure('This server does not run local voice models.')
    if (this.baixando.has(id) || this.ready(id)) return
    this.erros.delete(id)
    const m = this.catalog(id)
    const folder = this.modelFolder(id)
    const miss = m.arquivos.filter((a) => !this.readyFile(join(folder, a.nome), a.bytes))
    const bundle =
      this.o.pacote ?? (SHERPA_PACKAGES[this.plataforma as string] as { sha512: string; bytes: number })
    const withoutRuntime = !this.readyRuntime()
    const total = miss.reduce((s, a) => s + a.bytes, 0) + (withoutRuntime ? bundle.bytes : 0)
    const progress = { feitos: 0, total }
    this.baixando.set(id, progress)
    void (async () => {
      try {
        if (withoutRuntime) await this.downloadRuntime(bundle.sha512, bundle.bytes, progress)
        await mkdir(folder, { recursive: true })
        for (const a of miss) {
          const url = `https://huggingface.co/${m.repositorio}/resolve/${m.revisao}/${a.nome}`
          await this.downloadFile(url, join(folder, a.nome), 'sha256', a.sha256, 'hex', progress, a.bytes)
        }
      } catch (e) {
        this.erros.set(id, (e as Error).message)
        this.o.log?.warn('voice model download failed', { modelo: id, erro: String(e) })
      } finally {
        this.baixando.delete(id)
      }
    })()
  }

  private async downloadRuntime(sha512: string, bytes: number, progress: { feitos: number; total: number }) {
    const folder = this.runtimeFolder()
    const name = `sherpa-onnx-${this.plataforma}`
    const tgz = `${folder}.tgz`
    await mkdir(join(folder, '..'), { recursive: true })
    await this.downloadFile(
      `https://registry.npmjs.org/${name}/-/${name}-${SHERPA_VERSION}.tgz`,
      tgz,
      'sha512',
      sha512,
      'base64',
      progress,
      bytes,
    )
    const parcial = `${folder}.parcial`
    await rm(parcial, { recursive: true, force: true })
    await mkdir(parcial, { recursive: true })
    try {
      await this.extrai(tgz, parcial)
      await rm(folder, { recursive: true, force: true })
      await rename(parcial, folder)
    } finally {
      await rm(tgz, { force: true })
      await rm(parcial, { recursive: true, force: true })
    }
  }

  private async downloadFile(
    url: string,
    destination: string,
    algoritmo: 'sha256' | 'sha512',
    expected: string,
    format: 'hex' | 'base64',
    progress: { feitos: number; total: number },
    estimado: number,
  ) {
    const parcial = `${destination}.parcial`
    const r = await this.busca(url, { redirect: 'follow' })
    if (!r.ok || !r.body) throw new Failure('the download answered {status}', { status: r.status })
    const real = Number(r.headers.get('content-length'))
    if (real > 0) progress.total += real - estimado
    const hash = createHash(algoritmo)
    const f = await open(parcial, 'w', 0o600)
    try {
      const reader = r.body.getReader()
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        hash.update(value)
        await f.write(value)
        progress.feitos += value.length
      }
    } catch (e) {
      throw new Failure('the download stopped halfway: {reason}', { reason: e as Error })
    } finally {
      await f.close()
    }
    if (hash.digest(format) !== expected) {
      await rm(parcial, { force: true })
      throw new Failure('The downloaded file does not match. Try again.')
    }
    await rename(parcial, destination)
  }

  async remove(id: LocalModel) {
    if (this.baixando.has(id)) throw new Failure('Wait for the download to finish.')
    if (this.carregado?.id === id) this.drop()
    if (id === this.modeloFala) this.dropSpeech()
    this.erros.delete(id)
    await rm(this.modelFolder(id), { recursive: true, force: true })
  }

  private drop() {
    this.carregado = null
    if (this.relogio) clearTimeout(this.relogio)
    this.relogio = null
  }

  private reconhecedor(id: LocalVoiceModel): Promise<unknown> {
    if (this.carregado?.id === id) return this.carregado.reconhecedor
    this.addon ??= this.carregaAddon(this.addonPath())
    const addon = this.addon
    const m = this.catalog(id) as LocalVoiceCatalog
    const file = (n: string) => join(this.modelFolder(id), n)
    const [a, b, c, d] = m.arquivos.map((x) => file(x.nome)) as [string, string, string, string]
    const common = { numThreads: Math.min(4, availableParallelism()), provider: 'cpu', debug: 0 }
    const modelConfig =
      m.tipo === 'transducer'
        ? {
            ...common,
            transducer: { encoder: a, decoder: b, joiner: c },
            tokens: d,
            modelType: 'nemo_transducer',
          }
        : { ...common, whisper: { encoder: a, decoder: b, language: '', task: 'transcribe' }, tokens: c }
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

  transcribe(id: LocalVoiceModel, pcm: { amostras: Float32Array; taxa: number }): Promise<string | null> {
    if (!this.ready(id)) return Promise.reject(new Failure('The voice model has not been downloaded yet.'))
    const time = this.fila.then(async () => {
      if (this.relogio) clearTimeout(this.relogio)
      try {
        const addon = this.addon ?? this.carregaAddon(this.addonPath())
        this.addon = addon
        const rec = await this.reconhecedor(id)
        const flow = addon.createOfflineStream(rec)
        addon.acceptWaveformOffline(flow, { samples: pcm.amostras, sampleRate: pcm.taxa })
        const r = JSON.parse(await addon.decodeOfflineStreamAsync(rec, flow)) as { text?: string }
        const t = (r.text ?? '').replace(/\s+/g, ' ').trim()
        return t || null
      } finally {
        this.relogio = setTimeout(() => this.drop(), this.ociosoMs)
        this.relogio.unref?.()
      }
    })
    this.fila = time.catch(() => {})
    return time
  }

  private dropSpeech() {
    this.falante = null
    if (this.relogioFala) clearTimeout(this.relogioFala)
    this.relogioFala = null
  }

  private loadSpeaker(addon: AddonSherpa): Promise<unknown> {
    if (this.falante) return this.falante
    if (!addon.createOfflineTtsAsync) throw new Failure('This sherpa-onnx binary cannot speak.')
    const id = this.modeloFala
    const file = (n: string) => join(this.modelFolder(id), n)
    const speaker = addon.createOfflineTtsAsync({
      model: {
        supertonic: {
          durationPredictor: file('duration_predictor.int8.onnx'),
          textEncoder: file('text_encoder.int8.onnx'),
          vectorEstimator: file('vector_estimator.int8.onnx'),
          vocoder: file('vocoder.int8.onnx'),
          ttsJson: file('tts.json'),
          unicodeIndexer: file('unicode_indexer.bin'),
          voiceStyle: file('voice.bin'),
        },
        numThreads: Math.min(4, availableParallelism()),
        provider: 'cpu',
        debug: false,
      },
      maxNumSentences: 1,
    })
    this.falante = speaker
    speaker.catch(() => {
      if (this.falante === speaker) this.falante = null
    })
    return speaker
  }

  speech(
    text: string,
    o: { voz: number; velocidade: number; lingua: string; passos: number },
  ): Promise<{ amostras: Float32Array; taxa: number }> {
    if (!this.ready(this.modeloFala))
      return Promise.reject(new Failure('The spoken voice has not been downloaded yet.'))
    const time = this.fila.then(async () => {
      if (this.relogioFala) clearTimeout(this.relogioFala)
      try {
        const addon = this.addon ?? this.carregaAddon(this.addonPath())
        this.addon = addon
        const tts = await this.loadSpeaker(addon)
        if (!addon.offlineTtsGenerateAsyncWithConfig)
          throw new Failure('This sherpa-onnx binary cannot speak.')
        const r = await addon.offlineTtsGenerateAsyncWithConfig(tts, {
          text: text,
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
        this.relogioFala = setTimeout(() => this.dropSpeech(), this.ociosoMs)
        this.relogioFala.unref?.()
      }
    })
    this.fila = time.catch(() => {})
    return time
  }
}
