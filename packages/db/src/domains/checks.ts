import {
  type AuthorshipRole,
  type CheckRequest,
  type CheckRequestState,
  type Id,
  type PrAuthorship,
  type PrVerdict,
  VALID_VERDICT_BY_MS,
} from '@broto/types'
import { BaseDatabase } from '../base'
import { type Line, n, newId, or, s } from '../lines'

const branchWhere = (branch: string) => `ramo:${branch}`
const patchWhere = (patchId: string) => `patch:${patchId}`

const toAuthorship = (l: Line): PrAuthorship => {
  const where = s(l.location)
  return {
    workspaceId: s(l.workspace_id),
    repositorio: s(l.repository),
    ramo: where.startsWith('ramo:') ? where.slice(5) : null,
    patchId: where.startsWith('patch:') ? where.slice(6) : null,
    agenteId: s(l.agent_id),
    papel: s(l.role) as AuthorshipRole,
    numero: or<number>(l.number),
    em: n(l.last_at),
  }
}

const toVerdict = (l: Line): PrVerdict => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  repositorio: s(l.repository),
  numero: n(l.number),
  ramo: s(l.branch),
  patchId: s(l.patch_id),
  sha: s(l.sha),
  verificadorId: s(l.verifier_id),
  verificador: s(l.verifier),
  aprovado: n(l.approved) === 1,
  motivo: s(l.reason),
  auditoria: s(l.audit),
  prova: s(l.proof),
  em: n(l.at),
  valeAte: n(l.valid_until),
})

const toRequest = (l: Line): CheckRequest => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  repositorio: s(l.repository),
  numero: n(l.number),
  ramo: s(l.branch),
  patchId: s(l.patch_id),
  autorId: s(l.author_id),
  verificadorId: or<Id>(l.verifier_id),
  tarefaId: or<Id>(l.task_id),
  pessoaId: or<Id>(l.person_id),
  origemConversaId: or<Id>(l.source_conversation_id),
  origemTarefaId: or<Id>(l.source_task_id),
  estado: s(l.state) as CheckRequestState,
  criadoEm: n(l.created_at),
  atualizadoEm: n(l.updated_at),
})

export class Checks extends BaseDatabase {
  noteAuthorship(
    d: {
      workspaceId: Id
      repositorio: string
      agenteId: Id
      papel: AuthorshipRole
      ramo?: string | null
      patchId?: string | null
      numero?: number | null
    },
    inIn = Date.now(),
  ) {
    const repository = d.repositorio.toLowerCase()
    const places = [...(d.ramo ? [branchWhere(d.ramo)] : []), ...(d.patchId ? [patchWhere(d.patchId)] : [])]
    for (const where of places)
      this.exec(
        `INSERT INTO pr_authorship (workspace_id, repository, location, agent_id, role, number, first_at, last_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (repository, location, agent_id, role, workspace_id)
         DO UPDATE SET last_at = excluded.last_at, number = coalesce(excluded.number, number)`,
        d.workspaceId,
        repository,
        where,
        d.agenteId,
        d.papel,
        d.numero ?? null,
        inIn,
        inIn,
      )
  }

  prAuthorship(repository: string, branches: string[], patchId: string | null): PrAuthorship[] {
    const places = [...new Set(branches.filter(Boolean))].map(branchWhere)
    if (patchId) places.push(patchWhere(patchId))
    if (!places.length) return []
    return this.all(
      `SELECT * FROM pr_authorship WHERE repository = ? AND location IN (${places.map(() => '?').join(', ')})
       ORDER BY first_at`,
      repository.toLowerCase(),
      ...places,
    ).map(toAuthorship)
  }

  recentAuthorship(workspaceId: Id, since: number): PrAuthorship[] {
    return this.all(
      'SELECT * FROM pr_authorship WHERE workspace_id = ? AND last_at >= ? ORDER BY first_at LIMIT 2000',
      workspaceId,
      since,
    ).map(toAuthorship)
  }

  notePrVerdict(
    d: Omit<PrVerdict, 'id' | 'em' | 'valeAte'>,
    inIn = Date.now(),
    validMs = VALID_VERDICT_BY_MS,
  ): PrVerdict {
    const id = newId()
    this.exec(
      `INSERT INTO pr_verdicts (id, workspace_id, repository, number, branch, patch_id, sha, verifier_id, verifier,
        approved, reason, audit, proof, at, valid_until) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      d.repositorio.toLowerCase(),
      d.numero,
      d.ramo,
      d.patchId,
      d.sha,
      d.verificadorId,
      d.verificador,
      d.aprovado ? 1 : 0,
      d.motivo,
      d.auditoria,
      d.prova,
      inIn,
      inIn + validMs,
    )
    return toVerdict(this.um('SELECT * FROM pr_verdicts WHERE id = ?', id) as Line)
  }

  validVerdicts(workspaceId: Id, repository: string, patchId: string, now = Date.now()): PrVerdict[] {
    return this.all(
      `SELECT * FROM pr_verdicts WHERE workspace_id = ? AND repository = ? AND patch_id = ? AND valid_until > ?
       ORDER BY at, rowid`,
      workspaceId,
      repository.toLowerCase(),
      patchId,
      now,
    ).map(toVerdict)
  }

  recentVerdicts(workspaceId: Id, since: number): PrVerdict[] {
    return this.all(
      'SELECT * FROM pr_verdicts WHERE workspace_id = ? AND at >= ? ORDER BY at DESC, rowid DESC LIMIT 500',
      workspaceId,
      since,
    ).map(toVerdict)
  }

  createCheckRequest(
    d: Omit<CheckRequest, 'id' | 'criadoEm' | 'atualizadoEm' | 'tarefaId'>,
    inIn = Date.now(),
  ): CheckRequest | null {
    const id = newId()
    const r = this.exec(
      `INSERT OR IGNORE INTO pr_verification_requests (id, workspace_id, repository, number, branch, patch_id, author_id,
        verifier_id, person_id, source_conversation_id, source_task_id, state, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      d.repositorio.toLowerCase(),
      d.numero,
      d.ramo,
      d.patchId,
      d.autorId,
      d.verificadorId,
      d.pessoaId,
      d.origemConversaId,
      d.origemTarefaId,
      d.estado,
      inIn,
      inIn,
    )
    if (!r.changes) return null
    return toRequest(this.um('SELECT * FROM pr_verification_requests WHERE id = ?', id) as Line)
  }

  checkRequest(workspaceId: Id, repository: string, patchId: string): CheckRequest | null {
    const l = this.um(
      'SELECT * FROM pr_verification_requests WHERE workspace_id = ? AND repository = ? AND patch_id = ?',
      workspaceId,
      repository.toLowerCase(),
      patchId,
    )
    return l ? toRequest(l) : null
  }

  prRequests(workspaceId: Id, repository: string, number: number): CheckRequest[] {
    return this.all(
      'SELECT * FROM pr_verification_requests WHERE workspace_id = ? AND repository = ? AND number = ? ORDER BY created_at',
      workspaceId,
      repository.toLowerCase(),
      number,
    ).map(toRequest)
  }

  enableTaskARequest(id: Id, taskId: Id) {
    this.exec(
      'UPDATE pr_verification_requests SET task_id = ?, updated_at = ? WHERE id = ?',
      taskId,
      Date.now(),
      id,
    )
  }

  requestMarkWithoutVerdict(id: Id) {
    return (
      this.exec(
        `UPDATE pr_verification_requests SET state = 'no_verdict', updated_at = ? WHERE id = ? AND state = 'requested'`,
        Date.now(),
        id,
      ).changes > 0
    )
  }

  replyCheckRequest(workspaceId: Id, repository: string, patchId: string): CheckRequest | null {
    const r = this.exec(
      `UPDATE pr_verification_requests SET state = 'answered', updated_at = ?
       WHERE workspace_id = ? AND repository = ? AND patch_id = ? AND state <> 'answered'`,
      Date.now(),
      workspaceId,
      repository.toLowerCase(),
      patchId,
    )
    return r.changes ? this.checkRequest(workspaceId, repository, patchId) : null
  }

  recentRequests(workspaceId: Id, since: number): CheckRequest[] {
    return this.all(
      'SELECT * FROM pr_verification_requests WHERE workspace_id = ? AND updated_at >= ? ORDER BY updated_at DESC LIMIT 500',
      workspaceId,
      since,
    ).map(toRequest)
  }
}
