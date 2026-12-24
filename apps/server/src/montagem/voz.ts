import type { Config } from '@broto/config'
import type { Banco } from '@broto/db'
import type { VoiceSituation, Workspace } from '@broto/tipos'
import type { Contexto } from '../http/contexto'
import type { Log } from '../observabilidade'
import { escolheMotorDeVoz, type MotorEscolhido, transcreve } from '../voz'
import { lePcm, VozLocal } from '../vozLocal'

export interface DepsVoz {
  db: Banco
  cfg: Config
  log: Log
  chaves: Map<string, string>
  ambiente: Record<string, string | undefined>
  vozLocal?: VozLocal
  buscaVoz?: typeof fetch
}

export function criaVoz({ db, cfg, log, chaves, ambiente, buscaVoz, ...d }: DepsVoz): Contexto['voz'] {
  const vozLocal = d.vozLocal ?? new VozLocal({ dataDir: cfg.DATA_DIR, log })
  const motorDoWs = (ws: Workspace): MotorEscolhido | null =>
    escolheMotorDeVoz({
      motor: ws.ajustes.voz,
      chave: (n) => chaves.get(`${ws.id}:${n}`) || ambiente[n] || undefined,
      contas: db.contasIa(ws.id),
      chaveDaConta: (id) => chaves.get(`${ws.id}:conta-ia:${id}`) || '',
    })
  const transcreveNoWs = async (
    ws: Workspace,
    audio: Uint8Array,
    mime: string,
    contexto?: string,
  ): Promise<string | null> => {
    const m = motorDoWs(ws)
    if (!m) return null
    if (m.tipo === 'local') {
      const pcm = lePcm(audio)
      if (!pcm || !vozLocal.pronto(m.modelo)) return null
      return vozLocal.transcreve(m.modelo, pcm)
    }
    const nomes = [
      ...db.dicionarioDaVoz(ws.id),
      ...db.agentes(ws.id).map((a) => a.nome),
      ...db.canais(ws.id).map((x) => x.nome),
    ]
    return transcreve(m, audio, mime, {
      nomes,
      ...(contexto ? { contexto } : {}),
      ...(buscaVoz ? { busca: buscaVoz } : {}),
    })
  }
  const situacaoVoz = (ws: Workspace): VoiceSituation => {
    const m = motorDoWs(ws)
    const transcreve = m ? m.tipo === 'api' || vozLocal.pronto(m.modelo) : false
    return {
      transcreve,
      motor: ws.ajustes.voz ?? null,
      usando: m && transcreve ? m.descricao : null,
      local: transcreve && m?.tipo === 'local',
      localDisponivel: vozLocal.disponivel,
      locais: vozLocal.modelos.map((id) => ({ id, situacao: vozLocal.situacao(id) })),
      fala: vozLocal.situacao(vozLocal.modeloFala),
      chaveGuardada: Boolean(chaves.get(`${ws.id}:VOZ_API_KEY`)),
    }
  }
  return { local: vozLocal, situacao: situacaoVoz, motorDoWs, transcreve: transcreveNoWs }
}
