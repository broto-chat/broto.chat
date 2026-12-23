import type { Banco } from '@broto/db'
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

export const quemDe = (ctx: {
  agente: { workspaceId: Id; id: Id; nome: string }
  execucao: { id: Id }
}): Who => ({
  workspaceId: ctx.agente.workspaceId,
  agenteId: ctx.agente.id,
  agenteNome: ctx.agente.nome,
  execucaoId: ctx.execucao.id,
})

const doRepo = (repositorio: string): [string, string] => ['repositorio', repositorio.toLowerCase()]

export function contractNudge(db: Banco, quem: Who, repositorio: string, agora = Date.now()): string {
  if (db.eventos(quem.workspaceId, 1, { tipo: PROPOSED, dado: doRepo(repositorio) }).length) return ''
  const recente = db.eventos(quem.workspaceId, 1, {
    tipo: SUGGESTED,
    dado: doRepo(repositorio),
    desde: agora - SUGGEST_AGAIN_AFTER_MS,
  })
  if (recente.length) return ''
  db.registra({
    workspaceId: quem.workspaceId,
    tipo: SUGGESTED,
    atorTipo: 'agente',
    atorId: quem.agenteId,
    resumo: `${quem.agenteNome} was told ${repositorio} has no project contract`,
    dados: { repositorio: repositorio.toLowerCase(), execucaoId: quem.execucaoId },
  })
  return (
    `\n${repositorio} has no project contract (broto.json). Keep this task as it is, and when its PR is out, open a separate one that creates the contract: ` +
    'preparar_copia on a new branch (like chore/broto-contract), propose_contract there, verificar_projeto, and a PR with only broto.json and the ratchet, never mixed into a task PR. ' +
    'The person reviews it; closing it is a no, and broto does not bring it up again.'
  )
}

export function recordProposed(db: Banco, quem: Who, repositorio: string) {
  db.registra({
    workspaceId: quem.workspaceId,
    tipo: PROPOSED,
    atorTipo: 'agente',
    atorId: quem.agenteId,
    resumo: `${quem.agenteNome} proposed the project contract of ${repositorio}`,
    dados: { repositorio: repositorio.toLowerCase(), execucaoId: quem.execucaoId },
  })
}
