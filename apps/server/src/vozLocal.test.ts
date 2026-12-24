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
function wav(amostras: number[], taxa = 16000, canais = 1) {
  const dados = amostras.length * 2
  const b = new DataView(new ArrayBuffer(44 + dados))
  const escreve = (i: number, t: string) => {
    for (let k = 0; k < 4; k++) b.setUint8(i + k, t.charCodeAt(k))
  }
  escreve(0, 'RIFF')
  b.setUint32(4, 36 + dados, true)
  escreve(8, 'WAVE')
  escreve(12, 'fmt ')
  b.setUint32(16, 16, true)
  b.setUint16(20, 1, true)
  b.setUint16(22, canais, true)
  b.setUint32(24, taxa, true)
  b.setUint32(28, taxa * canais * 2, true)
  b.setUint16(32, canais * 2, true)
  b.setUint16(34, 16, true)
  escreve(36, 'data')
  b.setUint32(40, dados, true)
  for (const [i, v] of amostras.entries()) b.setInt16(44 + i * 2, v, true)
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

const conteudo = new TextEncoder().encode('modelo de mentira')
const catalogo: LocalVoiceCatalog[] = [
  {
    id: 'parakeet-tdt-v3',
    nome: 'Parakeet',
    descricao: '',
    repositorio: 'teste/parakeet',
    revisao: 'r1',
    tipo: 'transducer',
    arquivos: ['encoder', 'decoder', 'joiner', 'tokens'].map((nome) => ({
      nome,
      bytes: conteudo.length,
      sha256: createHash('sha256').update(conteudo).digest('hex'),
    })),
  },
]
const pacote = new TextEncoder().encode('pacote nativo')
const sha512 = createHash('sha512').update(pacote).digest('base64')

/** Um LocalVoice com rede, binário e tar falsos. */
function cria(
  o: {
    estraga?: string
    addon?: AddonSherpa
    ociosoMs?: number
    pacoteEstimado?: number
    segura?: Promise<void>
  } = {},
) {
  const dir = temporaryFolder('broto-vozlocal-')
  const pedidos: string[] = []
  const busca = (async (url: string) => {
    pedidos.push(url)
    if (o.estraga && url.endsWith(o.estraga)) return new Response('outra coisa')
    if (!url.endsWith('.tgz')) await o.segura
    const corpo = url.endsWith('.tgz') ? pacote : conteudo
    return new Response(corpo, { headers: { 'content-length': String(corpo.length) } })
  }) as unknown as typeof fetch
  const extrai = async (_tgz: string, destino: string) => {
    mkdirSync(join(destino, 'package'), { recursive: true })
    writeFileSync(join(destino, 'package', 'sherpa-onnx.node'), 'binário')
  }
  const carregados: string[] = []
  const v = new LocalVoice({
    dataDir: dir,
    busca,
    extrai,
    catalogo,
    pacote: { sha512, bytes: o.pacoteEstimado ?? pacote.length },
    plataforma: 'teste-x64',
    ociosoMs: o.ociosoMs ?? 60_000,
    carregaAddon: (caminho) => {
      carregados.push(caminho)
      if (!o.addon) throw new Error('sem binário')
      return o.addon
    },
  })
  return { v, dir, pedidos, carregados }
}

const espera = async (v: LocalVoice) => {
  for (let i = 0; i < 100 && v.situation('parakeet-tdt-v3').estado === 'baixando'; i++) await Bun.sleep(5)
}

describe('downloading the model', () => {
  test('downloads the binary and the pinned-version files and gets ready', async () => {
    const { v, pedidos } = cria()
    expect(v.situation('parakeet-tdt-v3')).toEqual({ estado: 'ausente' })
    v.download('parakeet-tdt-v3')
    expect(v.situation('parakeet-tdt-v3').estado).toBe('baixando')
    await espera(v)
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
    let solta = () => {}
    const segura = new Promise<void>((ok) => {
      solta = ok
    })
    const { v } = cria({ pacoteEstimado: 999, segura })
    v.download('parakeet-tdt-v3')
    // o pacote nativo já veio; os arquivos do modelo esperam
    for (
      let i = 0;
      i < 100 && (v.situation('parakeet-tdt-v3') as { feitos?: number }).feitos !== pacote.length;
      i++
    )
      await Bun.sleep(2)
    expect(v.situation('parakeet-tdt-v3')).toEqual({
      estado: 'baixando',
      feitos: pacote.length,
      total: pacote.length + 4 * conteudo.length,
    })
    solta()
    await espera(v)
    expect(v.ready('parakeet-tdt-v3')).toBe(true)
  })

  test('a file that does not match the hash is deleted and becomes an error', async () => {
    const { v, dir } = cria({ estraga: '/decoder' })
    v.download('parakeet-tdt-v3')
    await espera(v)
    expect(v.situation('parakeet-tdt-v3')).toEqual({
      estado: 'erro',
      motivo: 'The downloaded file does not match. Try again.',
    })
    const pasta = join(dir, 'voz', 'modelos', 'parakeet-tdt-v3')
    // o que passou pelo hash fica; o resto não deixa .parcial para trás
    expect(readdirSync(pasta).sort()).toEqual(['encoder'])
  })

  test('deleting removes the files from disk', async () => {
    const { v, dir } = cria()
    v.download('parakeet-tdt-v3')
    await espera(v)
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
  const addonFalso = () => {
    const chamadas = { carregou: 0, decodificou: 0, ao: [] as number[] }
    let emCurso = 0
    const addon: AddonSherpa = {
      createOfflineRecognizerAsync: async () => {
        chamadas.carregou++
        return { rec: true }
      },
      createOfflineStream: () => ({}),
      acceptWaveformOffline: (_f, onda) => chamadas.ao.push(onda.samples.length),
      decodeOfflineStreamAsync: async () => {
        emCurso++
        expect(emCurso).toBe(1)
        await Bun.sleep(5)
        emCurso--
        chamadas.decodificou++
        return JSON.stringify({ text: '  Oi   Teo, revisa o PR ' })
      },
    }
    return { addon, chamadas }
  }
  const pcm = { amostras: new Float32Array(1600), taxa: 16000 }

  test('without the downloaded model, it refuses', async () => {
    const { v } = cria()
    await expect(v.transcribe('parakeet-tdt-v3', pcm)).rejects.toThrow('has not been downloaded yet')
  })

  test('loads once, one transcription at a time, and cleans the spaces', async () => {
    const { addon, chamadas } = addonFalso()
    const { v, carregados, dir } = cria({ addon })
    v.download('parakeet-tdt-v3')
    await espera(v)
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
    const { addon, chamadas } = addonFalso()
    const { v } = cria({ addon, ociosoMs: 10 })
    v.download('parakeet-tdt-v3')
    await espera(v)
    await v.transcribe('parakeet-tdt-v3', pcm)
    await Bun.sleep(30)
    await v.transcribe('parakeet-tdt-v3', pcm)
    expect(chamadas.carregou).toBe(2)
  })

  test('a binary that does not load fails this time without jamming the queue', async () => {
    const { v } = cria()
    v.download('parakeet-tdt-v3')
    await espera(v)
    await expect(v.transcribe('parakeet-tdt-v3', pcm)).rejects.toThrow('sem binário')
    await expect(v.transcribe('parakeet-tdt-v3', pcm)).rejects.toThrow('sem binário')
  })
})
