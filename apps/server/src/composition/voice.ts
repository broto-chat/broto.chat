import type { Config } from '@broto/config'
import type { Db } from '@broto/db'
import type { VoiceSituation, Workspace } from '@broto/types'
import type { RouteContext } from '../http/context'
import type { Log } from '../observabilidade'
import { escolheMotorDeVoz, type MotorEscolhido, transcreve } from '../voz'
import { lePcm, VozLocal } from '../vozLocal'

export interface DepsVoice {
  db: Db
  cfg: Config
  log: Log
  chaves: Map<string, string>
  ambiente: Record<string, string | undefined>
  vozLocal?: VozLocal
  buscaVoz?: typeof fetch
}

export function createVoice({
  db,
  cfg,
  log,
  chaves,
  ambiente,
  buscaVoz,
  ...d
}: DepsVoice): RouteContext['voz'] {
  const localVoice = d.vozLocal ?? new VozLocal({ dataDir: cfg.DATA_DIR, log })
  const wsEngine = (ws: Workspace): MotorEscolhido | null =>
    escolheMotorDeVoz({
      motor: ws.ajustes.voz,
      chave: (n) => chaves.get(`${ws.id}:${n}`) || ambiente[n] || undefined,
      contas: db.aiAccounts(ws.id),
      chaveDaConta: (id) => chaves.get(`${ws.id}:conta-ia:${id}`) || '',
    })
  const transcribeInWs = async (
    ws: Workspace,
    audio: Uint8Array,
    mime: string,
    context?: string,
  ): Promise<string | null> => {
    const m = wsEngine(ws)
    if (!m) return null
    if (m.tipo === 'local') {
      const pcm = lePcm(audio)
      if (!pcm || !localVoice.pronto(m.modelo)) return null
      return localVoice.transcreve(m.modelo, pcm)
    }
    const names = [
      ...db.voiceDictionary(ws.id),
      ...db.agents(ws.id).map((a) => a.nome),
      ...db.channels(ws.id).map((x) => x.nome),
    ]
    return transcreve(m, audio, mime, {
      nomes: names,
      ...(context ? { contexto: context } : {}),
      ...(buscaVoz ? { busca: buscaVoz } : {}),
    })
  }
  const voiceSituation = (ws: Workspace): VoiceSituation => {
    const m = wsEngine(ws)
    const transcribe = m ? m.tipo === 'api' || localVoice.pronto(m.modelo) : false
    return {
      transcreve: transcribe,
      motor: ws.ajustes.voz ?? null,
      usando: m && transcribe ? m.descricao : null,
      local: transcribe && m?.tipo === 'local',
      localDisponivel: localVoice.disponivel,
      locais: localVoice.modelos.map((id) => ({ id, situacao: localVoice.situacao(id) })),
      fala: localVoice.situacao(localVoice.modeloFala),
      chaveGuardada: Boolean(chaves.get(`${ws.id}:VOZ_API_KEY`)),
    }
  }
  return { local: localVoice, situacao: voiceSituation, motorDoWs: wsEngine, transcreve: transcribeInWs }
}
