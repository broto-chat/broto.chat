import type { Id } from './id'

export type FindingType =
  'stalled_task' | 'forgotten_task' | 'pending_copy' | 'tight_disk' | 'brain' | 'archived_folder'

export type FindingState = 'open' | 'nudged' | 'asked' | 'snoozed' | 'resolved'

export type HousekeepingDecision = 'continue' | 'discontinue' | 'later'

export interface HousekeepingFinding {
  id: Id
  workspaceId: Id
  tipo: FindingType
  chave: string
  tarefaId: Id | null
  agenteId: Id | null
  pasta: string | null
  motivo: string
  pergunta: string | null
  estado: FindingState
  decisao: HousekeepingDecision | null
  ate: number | null
  criadoEm: number
  atualizadoEm: number
}

export const HOUSEKEEPING_OPTIONS: { texto: string; decisao: HousekeepingDecision }[] = [
  { texto: 'Continuar', decisao: 'continue' },
  { texto: 'Descontinuar', decisao: 'discontinue' },
  { texto: 'Deixar para daqui a 2 semanas', decisao: 'later' },
]

export function responseDecision(response: string): HousekeepingDecision | null {
  const r = response.trim().toLowerCase()
  return HOUSEKEEPING_OPTIONS.find((o) => o.texto.toLowerCase() === r)?.decisao ?? null
}

export interface HousekeepingSettings {
  ligada: boolean
  agenteId: Id | null
}

export const DEFAULT_HOUSEKEEPING: HousekeepingSettings = { ligada: true, agenteId: null }

export const HOUSEKEEPING_GROUP = 'zeladoria'

export interface FolderMeasurement {
  agenteId: Id
  maquinaId: Id | null
  trabalhosKb: number
  pastaKb: number
  compartilhadaKb: number
  livreKb: number
  totalKb: number
  medidoEm: number
}

export interface HousekeepingPanel {
  ligada: boolean
  zeladorId: Id | null
  achados: HousekeepingFinding[]
  pastas: FolderMeasurement[]
  feitos: { em: number; resumo: string }[]
}

export function lowDisk(m: Pick<FolderMeasurement, 'livreKb' | 'totalKb'>) {
  if (m.totalKb <= 0) return false
  return m.livreKb < 5 * 1024 * 1024 || m.livreKb / m.totalKb < 0.1
}

export function readableSpace(kb: number) {
  if (kb >= 1024 * 1024) return `${(kb / 1024 / 1024).toFixed(1).replace('.', ',')} GB`
  if (kb >= 1024) return `${Math.round(kb / 1024)} MB`
  return `${kb} KB`
}
