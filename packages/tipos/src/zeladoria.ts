import type { Id } from './id'

export type TipoAchado =
  'tarefa_parada' | 'tarefa_esquecida' | 'copia_pendente' | 'disco_apertado' | 'cerebro' | 'pasta_arquivada'

export type EstadoAchado = 'aberto' | 'cutucado' | 'perguntado' | 'adiado' | 'resolvido'

export type DecisaoZeladoria = 'continuar' | 'descontinuar' | 'depois'

export interface AchadoZeladoria {
  id: Id
  workspaceId: Id
  tipo: TipoAchado
  chave: string
  tarefaId: Id | null
  agenteId: Id | null
  pasta: string | null
  motivo: string
  pergunta: string | null
  estado: EstadoAchado
  decisao: DecisaoZeladoria | null
  ate: number | null
  criadoEm: number
  atualizadoEm: number
}

export const OPCOES_ZELADORIA: { texto: string; decisao: DecisaoZeladoria }[] = [
  { texto: 'Continuar', decisao: 'continuar' },
  { texto: 'Descontinuar', decisao: 'descontinuar' },
  { texto: 'Deixar para daqui a 2 semanas', decisao: 'depois' },
]

export function decisaoDaResposta(resposta: string): DecisaoZeladoria | null {
  const r = resposta.trim().toLowerCase()
  return OPCOES_ZELADORIA.find((o) => o.texto.toLowerCase() === r)?.decisao ?? null
}

export interface AjustesZeladoria {
  ligada: boolean
  agenteId: Id | null
}

export const ZELADORIA_PADRAO: AjustesZeladoria = { ligada: true, agenteId: null }

export const GRUPO_ZELADORIA = 'zeladoria'

export interface MedicaoPasta {
  agenteId: Id
  maquinaId: Id | null
  trabalhosKb: number
  pastaKb: number
  compartilhadaKb: number
  livreKb: number
  totalKb: number
  medidoEm: number
}

export interface PainelZeladoria {
  ligada: boolean
  zeladorId: Id | null
  achados: AchadoZeladoria[]
  pastas: MedicaoPasta[]
  feitos: { em: number; resumo: string }[]
}

export function discoApertado(m: Pick<MedicaoPasta, 'livreKb' | 'totalKb'>) {
  if (m.totalKb <= 0) return false
  return m.livreKb < 5 * 1024 * 1024 || m.livreKb / m.totalKb < 0.1
}

export function espacoLegivel(kb: number) {
  if (kb >= 1024 * 1024) return `${(kb / 1024 / 1024).toFixed(1).replace('.', ',')} GB`
  if (kb >= 1024) return `${Math.round(kb / 1024)} MB`
  return `${kb} KB`
}
