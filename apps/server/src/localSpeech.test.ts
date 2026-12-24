import { expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { LocalSpeechCatalog } from '@broto/types'
import { temporaryFolder } from '@broto/types/temporary'
import { type AddonSherpa, LocalVoice } from './localVoice'

const content = new TextEncoder().encode('modelo de mentira')
const bundle = new TextEncoder().encode('pacote nativo')
const names = [
  'duration_predictor.int8.onnx',
  'text_encoder.int8.onnx',
  'vector_estimator.int8.onnx',
  'vocoder.int8.onnx',
  'tts.json',
  'unicode_indexer.bin',
  'voice.bin',
]
const speechCatalog: LocalSpeechCatalog = {
  id: 'supertonic-3',
  nome: 'Supertonic',
  descricao: '',
  repositorio: 'teste/supertonic',
  revisao: 'r1',
  tipo: 'supertonic',
  arquivos: names.map((name) => ({
    nome: name,
    bytes: content.length,
    sha256: createHash('sha256').update(content).digest('hex'),
  })),
}

function create(addon: Partial<AddonSherpa>) {
  const dir = temporaryFolder('broto-falalocal-')
  const requests: string[] = []
  const v = new LocalVoice({
    dataDir: dir,
    catalogo: [],
    catalogoFala: speechCatalog,
    plataforma: 'teste-x64',
    pacote: { sha512: createHash('sha512').update(bundle).digest('base64'), bytes: bundle.length },
    busca: (async (url: string) => {
      requests.push(url)
      const body = url.endsWith('.tgz') ? bundle : content
      return new Response(body, { headers: { 'content-length': String(body.length) } })
    }) as unknown as typeof fetch,
    extrai: async (_tgz, destination) => {
      mkdirSync(join(destination, 'package'), { recursive: true })
      writeFileSync(join(destination, 'package', 'sherpa-onnx.node'), 'binário')
    },
    carregaAddon: () => addon as AddonSherpa,
  })
  return { v, pedidos: requests }
}

const wait = async (v: LocalVoice) => {
  for (let i = 0; i < 100 && v.situation(v.modeloFala).estado === 'baixando'; i++) await Bun.sleep(5)
}

test('the spoken voice downloads the same way as the transcription models', async () => {
  const { v, pedidos } = create({})
  expect(v.situation('supertonic-3')).toEqual({ estado: 'ausente' })
  v.download('supertonic-3')
  await wait(v)
  expect(v.ready('supertonic-3')).toBe(true)
  expect(pedidos).toContain('https://huggingface.co/teste/supertonic/resolve/r1/voice.bin')
  expect(v.modelos).toEqual([])
})

test('speaking before downloading refuses', async () => {
  const { v } = create({})
  await expect(v.speech('oi', { voz: 0, velocidade: 1, lingua: 'pt', passos: 5 })).rejects.toThrow(
    'has not been downloaded yet',
  )
})

test('speaks with the requested voice, speed and language, and loads the model only once', async () => {
  const configs: unknown[] = []
  const requests: { sid: number; speed: number; generationConfig: { numSteps: number; extra: unknown } }[] =
    []
  const { v } = create({
    createOfflineTtsAsync: async (config) => {
      configs.push(config)
      return { tts: true }
    },
    offlineTtsGenerateAsyncWithConfig: async (_tts, request) => {
      requests.push(request as (typeof requests)[number])
      return { samples: new Float32Array([0, 0.1]), sampleRate: 44100 }
    },
  })
  v.download('supertonic-3')
  await wait(v)
  const r = await v.speech('Olá', { voz: 3, velocidade: 1.25, lingua: 'pt', passos: 5 })
  await v.speech('De novo', { voz: 3, velocidade: 1, lingua: 'pt', passos: 8 })
  expect(r.taxa).toBe(44100)
  expect(configs).toHaveLength(1)
  expect(JSON.stringify(configs[0])).toContain('voice.bin')
  expect(requests[0]).toMatchObject({
    sid: 3,
    speed: 1.25,
    generationConfig: { numSteps: 5, extra: { lang: 'pt' } },
  })
  expect(requests[1]?.generationConfig.numSteps).toBe(8)
})

test('binary without speech warns instead of breaking', async () => {
  const { v } = create({})
  v.download('supertonic-3')
  await wait(v)
  await expect(v.speech('oi', { voz: 0, velocidade: 1, lingua: 'pt', passos: 5 })).rejects.toThrow(
    'cannot speak',
  )
})
