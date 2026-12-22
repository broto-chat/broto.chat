import {
  type AutoriaPr,
  type EstadoPedidoVerificacao,
  type Id,
  type PapelAutoria,
  type PedidoVerificacao,
  VEREDITO_VALE_POR_MS,
  type VereditoPr,
} from '@broto/tipos'
import { BaseBanco } from '../base'
import { type Linha, n, novoId, ou, s } from '../linhas'

const ondeDoRamo = (ramo: string) => `ramo:${ramo}`
const ondeDoPatch = (patchId: string) => `patch:${patchId}`

const paraAutoria = (l: Linha): AutoriaPr => {
  const onde = s(l.location)
  return {
    workspaceId: s(l.workspace_id),
    repositorio: s(l.repository),
    ramo: onde.startsWith('ramo:') ? onde.slice(5) : null,
    patchId: onde.startsWith('patch:') ? onde.slice(6) : null,
    agenteId: s(l.agent_id),
    papel: s(l.role) as PapelAutoria,
    numero: ou<number>(l.number),
    em: n(l.last_at),
  }
}

const paraVeredito = (l: Linha): VereditoPr => ({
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

const paraPedido = (l: Linha): PedidoVerificacao => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  repositorio: s(l.repository),
  numero: n(l.number),
  ramo: s(l.branch),
  patchId: s(l.patch_id),
  autorId: s(l.author_id),
  verificadorId: ou<Id>(l.verifier_id),
  tarefaId: ou<Id>(l.task_id),
  pessoaId: ou<Id>(l.person_id),
  origemConversaId: ou<Id>(l.source_conversation_id),
  origemTarefaId: ou<Id>(l.source_task_id),
  estado: s(l.state) as EstadoPedidoVerificacao,
  criadoEm: n(l.created_at),
  atualizadoEm: n(l.updated_at),
})

export class Verificacoes extends BaseBanco {
  anotaAutoria(
    d: {
      workspaceId: Id
      repositorio: string
      agenteId: Id
      papel: PapelAutoria
      ramo?: string | null
      patchId?: string | null
      numero?: number | null
    },
    em = Date.now(),
  ) {
    const repositorio = d.repositorio.toLowerCase()
    const lugares = [...(d.ramo ? [ondeDoRamo(d.ramo)] : []), ...(d.patchId ? [ondeDoPatch(d.patchId)] : [])]
    for (const onde of lugares)
      this.roda(
        `INSERT INTO pr_authorship (workspace_id, repository, location, agent_id, role, number, first_at, last_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (repository, location, agent_id, role, workspace_id)
         DO UPDATE SET last_at = excluded.last_at, number = coalesce(excluded.number, number)`,
        d.workspaceId,
        repositorio,
        onde,
        d.agenteId,
        d.papel,
        d.numero ?? null,
        em,
        em,
      )
  }

  autoriaDoPr(repositorio: string, ramos: string[], patchId: string | null): AutoriaPr[] {
    const lugares = [...new Set(ramos.filter(Boolean))].map(ondeDoRamo)
    if (patchId) lugares.push(ondeDoPatch(patchId))
    if (!lugares.length) return []
    return this.todos(
      `SELECT * FROM pr_authorship WHERE repository = ? AND location IN (${lugares.map(() => '?').join(', ')})
       ORDER BY first_at`,
      repositorio.toLowerCase(),
      ...lugares,
    ).map(paraAutoria)
  }

  autoriaRecente(workspaceId: Id, desde: number): AutoriaPr[] {
    return this.todos(
      'SELECT * FROM pr_authorship WHERE workspace_id = ? AND last_at >= ? ORDER BY first_at LIMIT 2000',
      workspaceId,
      desde,
    ).map(paraAutoria)
  }

  anotaVereditoPr(
    d: Omit<VereditoPr, 'id' | 'em' | 'valeAte'>,
    em = Date.now(),
    valeMs = VEREDITO_VALE_POR_MS,
  ): VereditoPr {
    const id = novoId()
    this.roda(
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
      em,
      em + valeMs,
    )
    return paraVeredito(this.um('SELECT * FROM pr_verdicts WHERE id = ?', id) as Linha)
  }

  vereditosValidos(workspaceId: Id, repositorio: string, patchId: string, agora = Date.now()): VereditoPr[] {
    return this.todos(
      `SELECT * FROM pr_verdicts WHERE workspace_id = ? AND repository = ? AND patch_id = ? AND valid_until > ?
       ORDER BY at, rowid`,
      workspaceId,
      repositorio.toLowerCase(),
      patchId,
      agora,
    ).map(paraVeredito)
  }

  vereditosRecentes(workspaceId: Id, desde: number): VereditoPr[] {
    return this.todos(
      'SELECT * FROM pr_verdicts WHERE workspace_id = ? AND at >= ? ORDER BY at DESC, rowid DESC LIMIT 500',
      workspaceId,
      desde,
    ).map(paraVeredito)
  }

  criaPedidoVerificacao(
    d: Omit<PedidoVerificacao, 'id' | 'criadoEm' | 'atualizadoEm' | 'tarefaId'>,
    em = Date.now(),
  ): PedidoVerificacao | null {
    const id = novoId()
    const r = this.roda(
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
      em,
      em,
    )
    if (!r.changes) return null
    return paraPedido(this.um('SELECT * FROM pr_verification_requests WHERE id = ?', id) as Linha)
  }

  pedidoVerificacao(workspaceId: Id, repositorio: string, patchId: string): PedidoVerificacao | null {
    const l = this.um(
      'SELECT * FROM pr_verification_requests WHERE workspace_id = ? AND repository = ? AND patch_id = ?',
      workspaceId,
      repositorio.toLowerCase(),
      patchId,
    )
    return l ? paraPedido(l) : null
  }

  pedidosDoPr(workspaceId: Id, repositorio: string, numero: number): PedidoVerificacao[] {
    return this.todos(
      'SELECT * FROM pr_verification_requests WHERE workspace_id = ? AND repository = ? AND number = ? ORDER BY created_at',
      workspaceId,
      repositorio.toLowerCase(),
      numero,
    ).map(paraPedido)
  }

  ligaPedidoATarefa(id: Id, tarefaId: Id) {
    this.roda(
      'UPDATE pr_verification_requests SET task_id = ?, updated_at = ? WHERE id = ?',
      tarefaId,
      Date.now(),
      id,
    )
  }

  marcaPedidoSemVeredito(id: Id) {
    return (
      this.roda(
        `UPDATE pr_verification_requests SET state = 'sem_veredito', updated_at = ? WHERE id = ? AND state = 'pedido'`,
        Date.now(),
        id,
      ).changes > 0
    )
  }

  respondePedidoVerificacao(workspaceId: Id, repositorio: string, patchId: string): PedidoVerificacao | null {
    const r = this.roda(
      `UPDATE pr_verification_requests SET state = 'respondido', updated_at = ?
       WHERE workspace_id = ? AND repository = ? AND patch_id = ? AND state <> 'respondido'`,
      Date.now(),
      workspaceId,
      repositorio.toLowerCase(),
      patchId,
    )
    return r.changes ? this.pedidoVerificacao(workspaceId, repositorio, patchId) : null
  }

  pedidosRecentes(workspaceId: Id, desde: number): PedidoVerificacao[] {
    return this.todos(
      'SELECT * FROM pr_verification_requests WHERE workspace_id = ? AND updated_at >= ? ORDER BY updated_at DESC LIMIT 500',
      workspaceId,
      desde,
    ).map(paraPedido)
  }
}
