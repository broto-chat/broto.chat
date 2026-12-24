import type { Db } from '@broto/db'
import type { Id } from '@broto/tipos'

export const PROPOSED = 'contract.proposed'
export const SUGGESTED = 'contract.suggested'
export const SUGGEST_AGAIN_AFTER_MS = 7 * 86_400_000

interface Who {
  workspaceId: Id
  agenteId: Id
  agenteNome: string
  execucaoId: Id
}

export const whoOf = (ctx: {
  agente: { workspaceId: Id; id: Id; nome: string }
  execucao: { id: Id }
}): Who => ({
  workspaceId: ctx.agente.workspaceId,
  agenteId: ctx.agente.id,
  agenteNome: ctx.agente.nome,
  execucaoId: ctx.execucao.id,
})

const ofRepo = (repository: string): [string, string] => ['repositorio', repository.toLowerCase()]

export function contractNudge(db: Db, who: Who, repository: string, now = Date.now()): string {
  if (db.events(who.workspaceId, 1, { tipo: PROPOSED, dado: ofRepo(repository) }).length) return ''
  const recent = db.events(who.workspaceId, 1, {
    tipo: SUGGESTED,
    dado: ofRepo(repository),
    desde: now - SUGGEST_AGAIN_AFTER_MS,
  })
  if (recent.length) return ''
  db.register({
    workspaceId: who.workspaceId,
    tipo: SUGGESTED,
    atorTipo: 'agent',
    atorId: who.agenteId,
    resumo: `${who.agenteNome} was told ${repository} has no project contract`,
    dados: { repositorio: repository.toLowerCase(), execucaoId: who.execucaoId },
  })
  return (
    `\n${repository} has no project contract (broto.json). Keep this task as it is, and when its PR is out, open a separate one that creates the contract: ` +
    'preparar_copia on a new branch (like chore/broto-contract), propose_contract there, verificar_projeto, and a PR with only broto.json and the ratchet, never mixed into a task PR. ' +
    'The person reviews it; closing it is a no, and broto does not bring it up again.'
  )
}

export function recordProposed(db: Db, who: Who, repository: string) {
  db.register({
    workspaceId: who.workspaceId,
    tipo: PROPOSED,
    atorTipo: 'agent',
    atorId: who.agenteId,
    resumo: `${who.agenteNome} proposed the project contract of ${repository}`,
    dados: { repositorio: repository.toLowerCase(), execucaoId: who.execucaoId },
  })
}
