import type { OperationAgent } from '@broto/types'

export const operationGroups = (agents: OperationAgent[]) => ({
  rodando: agents.filter((a) => a.trabalho?.estado === 'running'),
  esperando: agents.filter((a) => a.trabalho?.estado === 'waiting'),
  livres: agents.filter((a) => !a.trabalho && !a.naFila),
})
