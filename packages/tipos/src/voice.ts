import { withTexts } from './lazyTexts'

export const DICTATION_LIMIT_MS = 5 * 60_000

export type LocalVoiceModel = 'parakeet-tdt-v3' | 'whisper-small'

export interface VoiceModelFile {
  nome: string
  bytes: number
  sha256: string
}

export interface LocalVoiceCatalog {
  id: LocalVoiceModel
  nome: string
  descricao: string
  repositorio: string
  revisao: string
  tipo: 'transducer' | 'whisper'
  arquivos: VoiceModelFile[]
}

const BASE_VOICE_MODELS: Omit<LocalVoiceCatalog, 'descricao'>[] = [
  {
    id: 'parakeet-tdt-v3',
    nome: 'Parakeet TDT v3',
    repositorio: 'csukuangfj/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8',
    revisao: '47ae16ffe8296c615b38407145d645adf5f9e8c0',
    tipo: 'transducer',
    arquivos: [
      {
        nome: 'encoder.int8.onnx',
        bytes: 653_312_901,
        sha256: '269c3819b33395c9a85b68afa6378d76cb52ccb2f38cb9e657285c23e0a1ebe8',
      },
      {
        nome: 'decoder.int8.onnx',
        bytes: 11_845_274,
        sha256: '0222a86147299d4dee90edf95b6d13827edb42ad8b7c9cf0b2582f030937c0b5',
      },
      {
        nome: 'joiner.int8.onnx',
        bytes: 6_355_277,
        sha256: 'cbd02f3696e9944970111fb439d9c3fd365a80374565f13f2b9c7007d253fc98',
      },
      {
        nome: 'tokens.txt',
        bytes: 93_939,
        sha256: 'd58544679ea4bc6ac563d1f545eb7d474bd6cfa467f0a6e2c1dc1c7d37e3c35d',
      },
    ],
  },
  {
    id: 'whisper-small',
    nome: 'Whisper Small',
    repositorio: 'csukuangfj/sherpa-onnx-whisper-small',
    revisao: '8f3c18b358db4d1f2fc1eae49d75cd20989e4309',
    tipo: 'whisper',
    arquivos: [
      {
        nome: 'small-encoder.int8.onnx',
        bytes: 112_442_483,
        sha256: '4cbe7b22fa9026b843b60a68640c747de05bafb1a11b57edc0e66c232d9f33a9',
      },
      {
        nome: 'small-decoder.int8.onnx',
        bytes: 262_226_114,
        sha256: 'acad50b5c782696e91b55914cc5ab4f756f1532f76e22aa6fc615f39fb69a8ee',
      },
      {
        nome: 'small-tokens.txt',
        bytes: 816_730,
        sha256: 'b34b360dbb493e781e479794586d661700670d65564001f23024971d1f2fa126',
      },
    ],
  },
]

export const LOCAL_VOICE_MODELS: LocalVoiceCatalog[] = BASE_VOICE_MODELS.map((m) =>
  withTexts(m, { descricao: `voice.local.${m.id}.desc` }),
)

export const voiceModelSize = (m: { arquivos: VoiceModelFile[] }) =>
  m.arquivos.reduce((s, a) => s + a.bytes, 0)

export type LocalSpeechModel = 'supertonic-3'

export interface LocalSpeechCatalog {
  id: LocalSpeechModel
  nome: string
  descricao: string
  repositorio: string
  revisao: string
  tipo: 'supertonic'
  arquivos: VoiceModelFile[]
}

const BASE_SPEECH_MODEL: Omit<LocalSpeechCatalog, 'descricao'> = {
  id: 'supertonic-3',
  nome: 'Supertonic 3',
  repositorio: 'csukuangfj2/sherpa-onnx-supertonic-3-tts-int8-2026-05-11',
  revisao: 'cca5a0e6c96e1d2c720986bf7e75fcc81dee3ae4',
  tipo: 'supertonic',
  arquivos: [
    {
      nome: 'duration_predictor.int8.onnx',
      bytes: 3_700_147,
      sha256: 'c3eb91414d5ff8a7a239b7fe9e34e7e2bf8a8140d8375ffb14718b1c639325db',
    },
    {
      nome: 'text_encoder.int8.onnx',
      bytes: 36_416_150,
      sha256: 'c7befd5ea8c3119769e8a6c1486c4edc6a3bc8365c67621c881bbb774b9902ff',
    },
    {
      nome: 'vector_estimator.int8.onnx',
      bytes: 78_400_833,
      sha256: '20cd86fa5c6effedfda0e7cffe5b0569ca401c440a0c3a1d72bf39286c0db3fd',
    },
    {
      nome: 'vocoder.int8.onnx',
      bytes: 25_991_073,
      sha256: 'e923d60f53f95eb1ce235f1dc33ec56d9c057823c96fa6f8acf98f32b0da6152',
    },
    {
      nome: 'tts.json',
      bytes: 8_253,
      sha256: '42078d3aef1cd43ab43021f3c54f47d2d75ceb4e75f627f118890128b06a0d09',
    },
    {
      nome: 'unicode_indexer.bin',
      bytes: 262_144,
      sha256: '8402ca48e5189a8950138580b0fff64db6f072f24ac07cd54ba8b2fbb9883b30',
    },
    {
      nome: 'voice.bin',
      bytes: 517_168,
      sha256: '67d5209b0ee8ce6c74105ffbe12fe6a7628aea3b4ba2fcb308a4a67938a93ce8',
    },
  ],
}

export const LOCAL_SPEECH_MODEL: LocalSpeechCatalog = withTexts(BASE_SPEECH_MODEL, {
  descricao: 'voice.speech.supertonic-3.desc',
})

export const SPEECH_VOICES = 10
export const SPEECH_CHARACTERS_LIMIT = 1200

export type VoiceProvider = 'openai' | 'groq' | 'outro'

export const VOICE_PROVIDERS: { id: VoiceProvider; nome: string; url: string; modelos: string[] }[] = [
  {
    id: 'openai',
    nome: 'OpenAI',
    url: 'https://api.openai.com/v1',
    modelos: ['gpt-4o-mini-transcribe', 'gpt-4o-transcribe', 'whisper-1'],
  },
  {
    id: 'groq',
    nome: 'Groq',
    url: 'https://api.groq.com/openai/v1',
    modelos: ['whisper-large-v3-turbo', 'whisper-large-v3'],
  },
  withTexts({ id: 'outro' as const, url: '', modelos: [] }, { nome: 'voice.provider.outro' }),
]

export function addressVoiceProvider(url: string | undefined): VoiceProvider | null {
  if (!url) return 'openai'
  if (/openrouter\.ai/.test(url)) return null
  if (/groq\.com/.test(url)) return 'groq'
  if (/api\.openai\.com/.test(url)) return 'openai'
  return 'outro'
}

export type VoiceEngine =
  | { tipo: 'local'; modelo: LocalVoiceModel }
  | { tipo: 'conta'; contaId: string; modelo: string }
  | { tipo: 'chave'; provedor: VoiceProvider; url?: string; modelo: string }

export type VoiceModelState =
  | { estado: 'ausente' }
  | { estado: 'baixando'; feitos: number; total: number }
  | { estado: 'pronto' }
  | { estado: 'erro'; motivo: string }

export interface VoiceSituation {
  transcreve: boolean
  motor: VoiceEngine | null
  usando: string | null
  local: boolean
  localDisponivel: boolean
  locais: { id: LocalVoiceModel; situacao: VoiceModelState }[]
  fala?: VoiceModelState
  chaveGuardada: boolean
}
