import type { VoiceSituation } from '@broto/types'
import { translate } from '@broto/types'
import { ApiError, pede } from './api'

export interface SpeechRequest {
  texto: string
  voz: number
  velocidade: number
  rapido?: boolean
}

export const speech = {
  baixa: (ws: string) => pede<VoiceSituation>('POST', `/w/${ws}/voice/local/supertonic-3`),
  apaga: (ws: string) => pede<VoiceSituation>('DELETE', `/w/${ws}/voice/local/supertonic-3`),
  audio: async (ws: string, p: SpeechRequest, signal?: AbortSignal): Promise<Blob> => {
    const r = await fetch(`/api/w/${ws}/voice/speech`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(p),
      credentials: 'same-origin',
      ...(signal ? { signal: signal } : {}),
    })
    if (!r.ok) {
      const data = (await r.json().catch(() => ({}))) as { erro?: string }
      throw new ApiError(r.status, data.erro ?? translate('client.voiceFailed'))
    }
    return r.blob()
  },
}
