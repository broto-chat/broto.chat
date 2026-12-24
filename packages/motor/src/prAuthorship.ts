import type { Db } from '@broto/db'
import type { AuthorshipRole, Id, PrVerdict } from '@broto/tipos'

export type VerdictQuery =
  | { ok: true; veredito: PrVerdict }
  | { ok: false; falta: 'nenhum' | 'autor' | 'reprovado'; veredito?: PrVerdict }

export interface PrWhere {
  workspaceId: Id
  repositorio: string
  agenteId: Id
  ramo?: string | null
  patchId?: string | null
  numero?: number | null
}

export function noteAuthor(db: Db, role: AuthorshipRole, d: PrWhere) {
  if (!d.repositorio || (!d.ramo && !d.patchId)) return
  db.noteAuthorship({ ...d, papel: role })
}

export function prAuthors(db: Db, repository: string, branches: string[], patchId: string | null) {
  return new Set(db.prAuthorship(repository, branches, patchId).map((a) => a.agenteId))
}

export function verdictQuery(
  db: Db,
  workspaceId: Id,
  repository: string,
  patchId: string,
  authors: Set<string>,
  now = Date.now(),
): VerdictQuery {
  const valid = db.validVerdicts(workspaceId, repository, patchId, now)
  const last = valid.filter((v) => !authors.has(v.verificadorId)).at(-1)
  if (last?.aprovado) return { ok: true, veredito: last }
  if (last) return { ok: false, falta: 'reprovado', veredito: last }
  const ofAuthor = valid.at(-1)
  return ofAuthor ? { ok: false, falta: 'autor', veredito: ofAuthor } : { ok: false, falta: 'nenhum' }
}
