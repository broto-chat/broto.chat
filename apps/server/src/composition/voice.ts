import type { Config } from '@broto/config'
import type { Db } from '@broto/db'
import type { VoiceSituation, Workspace } from '@broto/types'
import type { RouteContext } from '../http/context'
import { LocalVoice, readPcm } from '../localVoice'
import type { Log } from '../observability'
import { type ChosenEngine, chooseVoiceEngine, settingsAddress, transcribe } from '../voice'
import { environmentFor } from './aiAccounts'

export interface DepsVoice {
  db: Db
  cfg: Config
  log: Log
  chaves: Map<string, string>
  ambiente: Record<string, string | undefined>
  vozLocal?: LocalVoice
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
  const localVoice = d.vozLocal ?? new LocalVoice({ dataDir: cfg.DATA_DIR, log })
  const wsEngine = (ws: Workspace): ChosenEngine | null =>
    chooseVoiceEngine({
      motor: ws.ajustes.voz,
      chave: (n) =>
        chaves.get(`${ws.id}:${n}`) ||
        environmentFor(db, ambiente, chaves, ws.id, settingsAddress(ws.ajustes.voz))[n] ||
        undefined,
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
      const pcm = readPcm(audio)
      if (!pcm || !localVoice.ready(m.modelo)) return null
      return localVoice.transcribe(m.modelo, pcm)
    }
    const names = [
      ...db.voiceDictionary(ws.id),
      ...db.agents(ws.id).map((a) => a.nome),
      ...db.channels(ws.id).map((x) => x.nome),
    ]
    return transcribe(m, audio, mime, {
      nomes: names,
      ...(context ? { contexto: context } : {}),
      ...(buscaVoz ? { busca: buscaVoz } : {}),
    })
  }
  const voiceSituation = (ws: Workspace): VoiceSituation => {
    const m = wsEngine(ws)
    const transcribe = m ? m.tipo === 'api' || localVoice.ready(m.modelo) : false
    return {
      transcreve: transcribe,
      motor: ws.ajustes.voz ?? null,
      usando: m && transcribe ? m.descricao : null,
      local: transcribe && m?.tipo === 'local',
      localDisponivel: localVoice.disponivel,
      locais: localVoice.modelos.map((id) => ({ id, situacao: localVoice.situation(id) })),
      fala: localVoice.situation(localVoice.modeloFala),
      chaveGuardada: Boolean(chaves.get(`${ws.id}:VOZ_API_KEY`)),
    }
  }
  return { local: localVoice, situacao: voiceSituation, motorDoWs: wsEngine, transcreve: transcribeInWs }
}
