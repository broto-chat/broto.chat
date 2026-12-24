/** Voz neste servidor: WAV, download conferido pelo hash e o modelo que sai da memória. Sem rede. */

import { describe, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { LocalVoiceCatalog } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { type AddonSherpa, LocalVoice, plataformaSherpa, readPcm } from './localVoice'

/** WAV PCM de 16 bits com estas amostras inteiras. */
function wav(samples: number[], rate = 16000, channels = 1) {
  const data = samples.length * 2
  const b = new DataView(new ArrayBuffer(44 + data))
  const write = (i: number, t: string) => {
    for (let k = 0; k < 4; k++) b.setUint8(i + k, t.charCodeAt(k))
  }
  write(0, 'RIFF')
  b.setUint32(4, 36 + data, true)
  write(8, 'WAVE')
  write(12, 'fmt ')
  b.setUint32(16, 16, true)
  b.setUint16(20, 1, true)
  b.setUint16(22, channels, true)
  b.setUint32(24, rate, true)
  b.setUint32(28, rate * channels * 2, true)
  b.setUint16(32, channels * 2, true)
  b.setUint16(34, 16, true)
  write(36, 'data')
  b.setUint32(40, data, true)
  for (const [i, v] of samples.entries()) b.setInt16(44 + i * 2, v, true)
  return new Uint8Array(b.buffer)
}

describe('WAV audio', () => {
  test('reads 16-bit PCM and mixes the channels into one', () => {
    const mono = readPcm(wav([0, 16384, -32768]))
    expect(mono?.taxa).toBe(16000)
    expect([...(mono?.amostras ?? [])]).toEqual([0, 0.5, -1])
    const estereo = readPcm(wav([16384, 0, -16384, -16384], 48000, 2))
    expect(estereo?.taxa).toBe(48000)
    expect([...(estereo?.amostras ?? [])]).toEqual([0.25, -0.5])
  })

  test('what is not PCM WAV does not pass', () => {
    expect(readPcm(new Uint8Array([1, 2, 3]))).toBeNull()
    expect(readPcm(new TextEncoder().encode(`OggS${'x'.repeat(60)}`))).toBeNull()
  })
})

test('only platforms with a native package run local models', () => {
  expect(plataformaSherpa('darwin', 'arm64')).toBe('darwin-arm64')
  expect(plataformaSherpa('win32', 'x64')).toBe('win-x64')
  expect(plataformaSherpa('freebsd', 'x64')).toBeNull()
})

const content = new TextEncoder().encode('modelo de mentira')
const catalog: LocalVoiceCatalog[] = [
  {
    id: 'parakeet-tdt-v3',
    nome: 'Parakeet',
    descricao: '',
    repositorio: 'teste/parakeet',
    revisao: 'r1',
    tipo: 'transducer',
    arquivos: ['encoder', 'decoder', 'joiner', 'tokens'].map((name) => ({
      nome: name,
      bytes: content.length,
      sha256: createHash('sha256').update(content).digest('hex'),
    })),
  },
]
const bundle = new TextEncoder().encode('pacote nativo')
const sha512 = createHash('sha512').update(bundle).digest('base64')

/** Um LocalVoice com rede, binário e tar falsos. */
function create(
  o: {
    estraga?: string
    addon?: AddonSherpa
    ociosoMs?: number
    pacoteEstimado?: number
    segura?: Promise<void>
  } = {},
) {
  const dir = temporaryFolder('broto-vozlocal-')
  const requests: string[] = []
  const search = (async (url: string) => {
    requests.push(url)
    if (o.estraga && url.endsWith(o.estraga)) return new Response('outra coisa')
    if (!url.endsWith('.tgz')) await o.segura
    const body = url.endsWith('.tgz') ? bundle : content
    return new Response(body, { headers: { 'content-length': String(body.length) } })
  }) as unknown as typeof fetch
  const extract = async (_tgz: string, destination: string) => {
    mkdirSync(join(destination, 'package'), { recursive: true })
    writeFileSync(join(destination, 'package', 'sherpa-onnx.node'), 'binário')
  }
  const carregados: string[] = []
  const v = new LocalVoice({
    dataDir: dir,
    busca: search,
    extrai: extract,
    catalogo: catalog,
    pacote: { sha512, bytes: o.pacoteEstimado ?? bundle.length },
    plataforma: 'teste-x64',
    ociosoMs: o.ociosoMs ?? 60_000,
    carregaAddon: (path) => {
      carregados.push(path)
      if (!o.addon) throw new Error('sem binário')
      return o.addon
    },
  })
  return { v, dir, pedidos: requests, carregados }
}

const wait = async (v: LocalVoice) => {
  for (let i = 0; i < 100 && v.situation('parakeet-tdt-v3').estado === 'baixando'; i++) await Bun.sleep(5)
}

describe('downloading the model', () => {
  test('downloads the binary and the pinned-version files and gets ready', async () => {
    const { v, pedidos } = create()
    expect(v.situation('parakeet-tdt-v3')).toEqual({ estado: 'ausente' })
    v.download('parakeet-tdt-v3')
    expect(v.situation('parakeet-tdt-v3').estado).toBe('baixando')
    await wait(v)
    expect(v.situation('parakeet-tdt-v3')).toEqual({ estado: 'pronto' })
    expect(pedidos[0]).toBe(
      'https://registry.npmjs.org/sherpa-onnx-teste-x64/-/sherpa-onnx-teste-x64-2.0.4.tgz',
    )
    expect(pedidos).toContain('https://huggingface.co/teste/parakeet/resolve/r1/encoder')
    // já pronto, pedir de novo não baixa nada
    v.download('parakeet-tdt-v3')
    expect(pedidos).toHaveLength(5)
  })

  test('the bar uses the real size of the package, not the estimate', async () => {
    let drop = () => {}
    const safe = new Promise<void>((ok) => {
      drop = ok
    })
    const { v } = create({ pacoteEstimado: 999, segura: safe })
    v.download('parakeet-tdt-v3')
    // o pacote nativo já veio; os arquivos do modelo esperam
    for (
      let i = 0;
      i < 100 && (v.situation('parakeet-tdt-v3') as { feitos?: number }).feitos !== bundle.length;
      i++
    )
      await Bun.sleep(2)
    expect(v.situation('parakeet-tdt-v3')).toEqual({
      estado: 'baixando',
      feitos: bundle.length,
      total: bundle.length + 4 * content.length,
    })
    drop()
    await wait(v)
    expect(v.ready('parakeet-tdt-v3')).toBe(true)
  })

  test('a file that does not match the hash is deleted and becomes an error', async () => {
    const { v, dir } = create({ estraga: '/decoder' })
    v.download('parakeet-tdt-v3')
    await wait(v)
    expect(v.situation('parakeet-tdt-v3')).toEqual({
      estado: 'erro',
      motivo: 'The downloaded file does not match. Try again.',
    })
    const folder = join(dir, 'voz', 'modelos', 'parakeet-tdt-v3')
    // o que passou pelo hash fica; o resto não deixa .parcial para trás
    expect(readdirSync(folder).sort()).toEqual(['encoder'])
  })

  test('deleting removes the files from disk', async () => {
    const { v, dir } = create()
    v.download('parakeet-tdt-v3')
    await wait(v)
    await v.remove('parakeet-tdt-v3')
    expect(existsSync(join(dir, 'voz', 'modelos', 'parakeet-tdt-v3'))).toBe(false)
    expect(v.situation('parakeet-tdt-v3').estado).toBe('ausente')
  })

  test('without a native package for this machine, it does not download', () => {
    const v = new LocalVoice({ dataDir: tmpdir(), plataforma: null })
    expect(v.disponivel).toBe(false)
    expect(() => v.download('parakeet-tdt-v3')).toThrow('does not run local voice models')
  })
})

describe('transcribing', () => {
  const fakeAddon = () => {
    const calls = { carregou: 0, decodificou: 0, ao: [] as number[] }
    let inProgress = 0
    const addon: AddonSherpa = {
      createOfflineRecognizerAsync: async () => {
        calls.carregou++
        return { rec: true }
      },
      createOfflineStream: () => ({}),
      acceptWaveformOffline: (_f, onda) => calls.ao.push(onda.samples.length),
      decodeOfflineStreamAsync: async () => {
        inProgress++
        expect(inProgress).toBe(1)
        await Bun.sleep(5)
        inProgress--
        calls.decodificou++
        return JSON.stringify({ text: '  Oi   Teo, revisa o PR ' })
      },
    }
    return { addon, chamadas: calls }
  }
  const pcm = { amostras: new Float32Array(1600), taxa: 16000 }

  test('without the downloaded model, it refuses', async () => {
    const { v } = create()
    await expect(v.transcribe('parakeet-tdt-v3', pcm)).rejects.toThrow('has not been downloaded yet')
  })

  test('loads once, one transcription at a time, and cleans the spaces', async () => {
    const { addon, chamadas } = fakeAddon()
    const { v, carregados, dir } = create({ addon })
    v.download('parakeet-tdt-v3')
    await wait(v)
    const r = await Promise.all([v.transcribe('parakeet-tdt-v3', pcm), v.transcribe('parakeet-tdt-v3', pcm)])
    expect(r).toEqual(['Oi Teo, revisa o PR', 'Oi Teo, revisa o PR'])
    expect(chamadas.carregou).toBe(1)
    expect(chamadas.decodificou).toBe(2)
    expect(chamadas.ao).toEqual([1600, 1600])
    expect(carregados).toEqual([
      join(dir, 'voz', 'runtime', 'sherpa-2.0.4-teste-x64', 'package', 'sherpa-onnx.node'),
    ])
  })

  test('idle, the model leaves memory and loads again later', async () => {
    const { addon, chamadas } = fakeAddon()
    const { v } = create({ addon, ociosoMs: 10 })
    v.download('parakeet-tdt-v3')
    await wait(v)
    await v.transcribe('parakeet-tdt-v3', pcm)
    await Bun.sleep(30)
    await v.transcribe('parakeet-tdt-v3', pcm)
    expect(chamadas.carregou).toBe(2)
  })

  test('a binary that does not load fails this time without jamming the queue', async () => {
    const { v } = create()
    v.download('parakeet-tdt-v3')
    await wait(v)
    await expect(v.transcribe('parakeet-tdt-v3', pcm)).rejects.toThrow('sem binário')
    await expect(v.transcribe('parakeet-tdt-v3', pcm)).rejects.toThrow('sem binário')
  })
})
