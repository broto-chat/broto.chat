import type { SituacaoVoz } from '@broto/tipos'
import { traduz } from '@broto/tipos'
import { ErroApi, pede } from './api'

export interface PedidoDeFala {
  texto: string
  voz: number
  velocidade: number
  rapido?: boolean
}

export const fala = {
  baixa: (ws: string) => pede<SituacaoVoz>('POST', `/w/${ws}/voice/local/supertonic-3`),
  apaga: (ws: string) => pede<SituacaoVoz>('DELETE', `/w/${ws}/voice/local/supertonic-3`),
  audio: async (ws: string, p: PedidoDeFala, sinal?: AbortSignal): Promise<Blob> => {
    const r = await fetch(`/api/w/${ws}/voice/speech`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(p),
      credentials: 'same-origin',
      ...(sinal ? { signal: sinal } : {}),
    })
    if (!r.ok) {
      const dados = (await r.json().catch(() => ({}))) as { erro?: string }
      throw new ErroApi(r.status, dados.erro ?? traduz('client.voiceFailed'))
    }
    return r.blob()
  },
}
