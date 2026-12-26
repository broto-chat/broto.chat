import type { Db } from '@broto/db'
import { type AiAccount, brainOfAccount, type Id, type MovedAgent, type Notice } from '@broto/types'

export function leaveDemo(
  db: Db,
  notify: (ws: Id, notice: Notice) => void,
  account: AiAccount,
  personId: Id,
): MovedAgent[] {
  const ws = account.workspaceId
  if (db.aiAccounts(ws).some((x) => x.id !== account.id)) return []
  const brain = brainOfAccount(account)
  if (!brain) return []
  const moved: MovedAgent[] = []
  for (const agent of db.agents(ws)) {
    if (agent.provedor !== 'demo' || (agent.somenteLocal && brain.provedor !== 'ollama')) continue
    const fresh = db.updateAgent(agent.id, { ...brain, contaIaId: null })
    if (!fresh) continue
    moved.push({ id: fresh.id, nome: fresh.nome })
    notify(ws, { tipo: 'agente', agente: fresh })
  }
  if (moved.length)
    db.register({
      workspaceId: ws,
      tipo: 'conta_ia.agentes_ligados',
      atorTipo: 'person',
      atorId: personId,
      resumo: `Moved ${moved.map((a) => a.nome).join(', ')} from demo mode to the AI account ${account.apelido}`,
      dados: { contaId: account.id, agentes: moved.map((a) => a.id) },
    })
  return moved
}
