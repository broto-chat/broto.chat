import {
  type AiAccount,
  addressVoiceProvider,
  LOCAL_VOICE_MODELS,
  type LocalVoiceModel,
  VOICE_PROVIDERS,
  type VoiceEngine,
} from '@broto/types'
import { Failure } from './failure'

export interface EngineOfVoice {
  url: string
  chave: string
  modelo: string
}

export const DEFAULT_ADDRESS = 'https://api.openai.com/v1'

const trimmed = (url: string | undefined) => url?.trim().replace(/\/+$/, '') || undefined

export const sameAddress = (chosen: string | undefined, server: string | undefined) =>
  trimmed(chosen) === (trimmed(server) ?? DEFAULT_ADDRESS)

export function settingsAddress(m: VoiceEngine | null | undefined) {
  if (m?.tipo !== 'chave') return undefined
  return trimmed(m.provedor === 'outro' ? m.url : VOICE_PROVIDERS.find((p) => p.id === m.provedor)?.url)
}

export function voiceEngine(key: (name: string) => string | undefined): EngineOfVoice | null {
  const url = key('VOZ_URL')?.trim()
  const k = key('VOZ_API_KEY')?.trim()
  if (url || k)
    return {
      url: (url || 'https://api.openai.com/v1').replace(/\/+$/, ''),
      chave: k ?? '',
      modelo: key('VOZ_MODELO')?.trim() || 'whisper-1',
    }
  const openai = key('OPENAI_API_KEY')?.trim()
  if (!openai) return null
  const base = (key('OPENAI_BASE_URL')?.trim() || 'https://api.openai.com/v1').replace(/\/+$/, '')
  if (/openrouter\.ai/.test(base)) return null
  return { url: base, chave: openai, modelo: /groq\.com/.test(base) ? 'whisper-large-v3-turbo' : 'whisper-1' }
}

export async function transcribe(
  m: EngineOfVoice,
  audio: Uint8Array,
  mime: string,
  o: { nomes?: string[]; contexto?: string; busca?: typeof fetch; prazoMs?: number } = {},
): Promise<string | null> {
  const form = new FormData()
  const ext = /ogg/.test(mime)
    ? 'ogg'
    : /mp4|m4a|aac/.test(mime)
      ? 'm4a'
      : /mpeg|mp3/.test(mime)
        ? 'mp3'
        : /wav/.test(mime)
          ? 'wav'
          : 'webm'
  form.append('file', new Blob([audio], { type: mime }), `voz.${ext}`)
  form.append('model', m.modelo)
  form.append('response_format', 'json')
  const prompt = [o.nomes?.length ? `${o.nomes.slice(0, 60).join(', ')}.` : '', o.contexto ?? '']
    .filter(Boolean)
    .join(' ')
    .slice(-800)
  if (prompt) form.append('prompt', prompt)
  const r = await (o.busca ?? fetch)(`${m.url}/audio/transcriptions`, {
    method: 'POST',
    headers: m.chave ? { authorization: `Bearer ${m.chave}` } : {},
    body: form,
    signal: AbortSignal.timeout(o.prazoMs ?? 90_000),
  })
  if (!r.ok) throw new Failure('the voice engine answered {status}', { status: r.status })
  const j = (await r.json().catch(() => ({}))) as { text?: string }
  const t = (j.text ?? '').replace(/\s+/g, ' ').trim()
  return t || null
}

export type ChosenEngine =
  | ({ tipo: 'api'; descricao: string } & EngineOfVoice)
  | { tipo: 'local'; modelo: LocalVoiceModel; descricao: string }

const providerName = (url: string) =>
  VOICE_PROVIDERS.find((p) => p.id === addressVoiceProvider(url))?.nome ?? 'Compatible service'

export function chooseVoiceEngine(o: {
  motor: VoiceEngine | null | undefined
  chave: (name: string) => string | undefined
  contas: AiAccount[]
  chaveDaConta: (id: string) => string
}): ChosenEngine | null {
  const m = o.motor
  if (!m) {
    const auto = voiceEngine(o.chave)
    return auto ? { tipo: 'api', ...auto, descricao: `${providerName(auto.url)}, ${auto.modelo}` } : null
  }
  if (m.tipo === 'local') {
    const name = LOCAL_VOICE_MODELS.find((x) => x.id === m.modelo)?.nome
    return name ? { tipo: 'local', modelo: m.modelo, descricao: `${name}, on this server` } : null
  }
  if (m.tipo === 'conta') {
    const account = o.contas.find((c) => c.id === m.contaId)
    if (!account || account.removidaEm || account.estado === 'disabled' || account.provedor !== 'openai')
      return null
    const url = (account.enderecoBase || 'https://api.openai.com/v1').replace(/\/+$/, '')
    const key = o.chaveDaConta(account.id)
    if (!key || !addressVoiceProvider(url)) return null
    return { tipo: 'api', url, chave: key, modelo: m.modelo, descricao: `${account.apelido}, ${m.modelo}` }
  }
  const provider = VOICE_PROVIDERS.find((p) => p.id === m.provedor)
  const url = settingsAddress(m)
  const key = o.chave('VOZ_API_KEY')?.trim() ?? ''
  if (!url || (!key && m.provedor !== 'outro')) return null
  return {
    tipo: 'api',
    url,
    chave: key,
    modelo: m.modelo,
    descricao: `${provider?.nome ?? 'Service'}, ${m.modelo}`,
  }
}
