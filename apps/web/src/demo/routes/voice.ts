import type { VoiceSituation } from '@broto/types'
import type { RequestRecord, ResponseRecord } from '../server'

const demoVoice: Omit<VoiceSituation, 'transcreve' | 'usando' | 'local'> = {
  motor: { tipo: 'local', modelo: 'parakeet-tdt-v3' },
  localDisponivel: true,
  locais: [
    { id: 'parakeet-tdt-v3', situacao: { estado: 'pronto' } },
    { id: 'whisper-small', situacao: { estado: 'ausente' } },
  ],
  chaveGuardada: false,
}

function demoVoiceSituation(): VoiceSituation {
  const m = demoVoice.motor
  const ready =
    m?.tipo !== 'local' || demoVoice.locais.find((l) => l.id === m.modelo)?.situacao.estado === 'pronto'
  const using = !m
    ? 'OpenAI, whisper-1'
    : m.tipo === 'local'
      ? `${m.modelo === 'parakeet-tdt-v3' ? 'Parakeet TDT v3' : 'Whisper Small'}, on this server`
      : m.modelo
  return {
    ...demoVoice,
    transcreve: ready,
    usando: ready ? using : null,
    local: ready && m?.tipo === 'local',
  }
}

export function voiceRoutes(p: RequestRecord): ResponseRecord | undefined {
  const [, , r2, r3, r4] = p.partes
  const b = p.corpo
  const m = p.metodo
  switch (r2) {
    case 'voz': {
      if (!r3 && m === 'PUT') {
        demoVoice.motor = (b.motor as VoiceSituation['motor']) ?? null
        if (b.chave !== undefined) demoVoice.chaveGuardada = Boolean(b.chave)
        return [200, demoVoiceSituation()]
      }
      if (r3 === 'transcreve')
        return [200, { texto: 'Teo, review the PR for the account screen and let me know when it passes.' }]
      if (r3 === 'local' && r4) {
        const l = demoVoice.locais.find((x) => x.id === r4)
        if (l) l.situacao = m === 'DELETE' ? { estado: 'ausente' } : { estado: 'pronto' }
        return [m === 'POST' ? 202 : 200, demoVoiceSituation()]
      }
      return [200, demoVoiceSituation()]
    }
  }
  return undefined
}
