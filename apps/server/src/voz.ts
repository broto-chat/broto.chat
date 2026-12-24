import {
  type AiAccount,
  addressVoiceProvider,
  LOCAL_VOICE_MODELS,
  type LocalVoiceModel,
  VOICE_PROVIDERS,
  type VoiceEngine,
} from '@broto/tipos'
import { Falha } from './falha'

export interface MotorDeVoz {
  url: string
  chave: string
  modelo: string
}

export function motorDeVoz(chave: (nome: string) => string | undefined): MotorDeVoz | null {
  const url = chave('VOZ_URL')?.trim()
  const k = chave('VOZ_API_KEY')?.trim()
  if (url || k)
    return {
      url: (url || 'https://api.openai.com/v1').replace(/\/+$/, ''),
      chave: k ?? '',
      modelo: chave('VOZ_MODELO')?.trim() || 'whisper-1',
    }
  const openai = chave('OPENAI_API_KEY')?.trim()
  if (!openai) return null
  const base = (chave('OPENAI_BASE_URL')?.trim() || 'https://api.openai.com/v1').replace(/\/+$/, '')
  if (/openrouter\.ai/.test(base)) return null
  return { url: base, chave: openai, modelo: /groq\.com/.test(base) ? 'whisper-large-v3-turbo' : 'whisper-1' }
}

export async function transcreve(
  m: MotorDeVoz,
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
  if (!r.ok) throw new Falha('the voice engine answered {status}', { status: r.status })
  const j = (await r.json().catch(() => ({}))) as { text?: string }
  const t = (j.text ?? '').replace(/\s+/g, ' ').trim()
  return t || null
}

export type MotorEscolhido =
  | ({ tipo: 'api'; descricao: string } & MotorDeVoz)
  | { tipo: 'local'; modelo: LocalVoiceModel; descricao: string }

const nomeDoProvedor = (url: string) =>
  VOICE_PROVIDERS.find((p) => p.id === addressVoiceProvider(url))?.nome ?? 'Compatible service'

export function escolheMotorDeVoz(o: {
  motor: VoiceEngine | null | undefined
  chave: (nome: string) => string | undefined
  contas: AiAccount[]
  chaveDaConta: (id: string) => string
}): MotorEscolhido | null {
  const m = o.motor
  if (!m) {
    const auto = motorDeVoz(o.chave)
    return auto ? { tipo: 'api', ...auto, descricao: `${nomeDoProvedor(auto.url)}, ${auto.modelo}` } : null
  }
  if (m.tipo === 'local') {
    const nome = LOCAL_VOICE_MODELS.find((x) => x.id === m.modelo)?.nome
    return nome ? { tipo: 'local', modelo: m.modelo, descricao: `${nome}, on this server` } : null
  }
  if (m.tipo === 'conta') {
    const conta = o.contas.find((c) => c.id === m.contaId)
    if (!conta || conta.removidaEm || conta.estado === 'disabled' || conta.provedor !== 'openai') return null
    const url = (conta.enderecoBase || 'https://api.openai.com/v1').replace(/\/+$/, '')
    const chave = o.chaveDaConta(conta.id)
    if (!chave || !addressVoiceProvider(url)) return null
    return { tipo: 'api', url, chave, modelo: m.modelo, descricao: `${conta.apelido}, ${m.modelo}` }
  }
  const prov = VOICE_PROVIDERS.find((p) => p.id === m.provedor)
  const url = (m.provedor === 'outro' ? m.url : prov?.url)?.trim().replace(/\/+$/, '')
  const chave = o.chave('VOZ_API_KEY')?.trim() ?? ''
  if (!url || (!chave && m.provedor !== 'outro')) return null
  return { tipo: 'api', url, chave, modelo: m.modelo, descricao: `${prov?.nome ?? 'Service'}, ${m.modelo}` }
}
