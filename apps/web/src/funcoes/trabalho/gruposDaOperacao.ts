import type { OperationAgent } from '@broto/types'

export const gruposDaOperacao = (agentes: OperationAgent[]) => ({
  rodando: agentes.filter((a) => a.trabalho?.estado === 'running'),
  esperando: agentes.filter((a) => a.trabalho?.estado === 'waiting'),
  livres: agentes.filter((a) => !a.trabalho && !a.naFila),
})
