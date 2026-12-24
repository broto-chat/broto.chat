import type { Agent } from '@broto/types'

const TIPO = 'application/x-broto-equipe'

export type Arrasto = { tipo: 'agent' | 'setor'; id: string }

type Mudanca = { responsavelId: string | null } | { setorId: string | null }

export const temArrasto = (dados: Pick<DataTransfer, 'types'>) => dados.types.includes(TIPO)

export const gravaArrasto = (dados: Pick<DataTransfer, 'setData'>, a: Arrasto) =>
  dados.setData(TIPO, JSON.stringify(a))

export function pegaArrasto(dados: Pick<DataTransfer, 'getData'>): Arrasto | null {
  try {
    return JSON.parse(dados.getData(TIPO)) as Arrasto
  } catch {
    return null
  }
}

export const ehAgente = (a: Arrasto) => a.tipo === 'agent'

export function agenteQueMuda<A extends Pick<Agent, 'id' | 'responsavelId' | 'setorId'>>(
  a: Arrasto,
  muda: Mudanca,
  agentes: A[],
): A | null {
  const agente = ehAgente(a) ? agentes.find((x) => x.id === a.id) : undefined
  if (!agente) return null
  const igual =
    'setorId' in muda ? agente.setorId === muda.setorId : agente.responsavelId === muda.responsavelId
  return igual ? null : agente
}
