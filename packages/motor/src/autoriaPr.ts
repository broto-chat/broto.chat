import type { Banco } from '@broto/db'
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

export function anotaAutor(db: Banco, papel: AuthorshipRole, d: OndeNoPr) {
  if (!d.repositorio || (!d.ramo && !d.patchId)) return
  db.anotaAutoria({ ...d, papel })
}

export function autoresDoPr(db: Banco, repositorio: string, ramos: string[], patchId: string | null) {
  return new Set(db.autoriaDoPr(repositorio, ramos, patchId).map((a) => a.agenteId))
}

export function consultaVeredito(
  db: Banco,
  workspaceId: Id,
  repositorio: string,
  patchId: string,
  autores: Set<string>,
  agora = Date.now(),
): ConsultaVeredito {
  const validos = db.vereditosValidos(workspaceId, repositorio, patchId, agora)
  const ultimo = validos.filter((v) => !autores.has(v.verificadorId)).at(-1)
  if (ultimo?.aprovado) return { ok: true, veredito: ultimo }
  if (ultimo) return { ok: false, falta: 'reprovado', veredito: ultimo }
  const doAutor = validos.at(-1)
  return doAutor ? { ok: false, falta: 'autor', veredito: doAutor } : { ok: false, falta: 'nenhum' }
}
