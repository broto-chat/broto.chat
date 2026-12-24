import type { Db } from '@broto/db'
import type { AuthorshipRole, Id, PrVerdict } from '@broto/tipos'

export type ConsultaVeredito =
  | { ok: true; veredito: PrVerdict }
  | { ok: false; falta: 'nenhum' | 'autor' | 'reprovado'; veredito?: PrVerdict }

export interface OndeNoPr {
  workspaceId: Id
  repositorio: string
  agenteId: Id
  ramo?: string | null
  patchId?: string | null
  numero?: number | null
}

export function anotaAutor(db: Db, papel: AuthorshipRole, d: OndeNoPr) {
  if (!d.repositorio || (!d.ramo && !d.patchId)) return
  db.noteAuthorship({ ...d, papel })
}

export function autoresDoPr(db: Db, repositorio: string, ramos: string[], patchId: string | null) {
  return new Set(db.prAuthorship(repositorio, ramos, patchId).map((a) => a.agenteId))
}

export function consultaVeredito(
  db: Db,
  workspaceId: Id,
  repositorio: string,
  patchId: string,
  autores: Set<string>,
  agora = Date.now(),
): ConsultaVeredito {
  const validos = db.validVerdicts(workspaceId, repositorio, patchId, agora)
  const ultimo = validos.filter((v) => !autores.has(v.verificadorId)).at(-1)
  if (ultimo?.aprovado) return { ok: true, veredito: ultimo }
  if (ultimo) return { ok: false, falta: 'reprovado', veredito: ultimo }
  const doAutor = validos.at(-1)
  return doAutor ? { ok: false, falta: 'autor', veredito: doAutor } : { ok: false, falta: 'nenhum' }
}
