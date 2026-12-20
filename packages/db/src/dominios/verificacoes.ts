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
  const onde = s(l.onde)
  return {
    workspaceId: s(l.workspace_id),
    repositorio: s(l.repositorio),
    ramo: onde.startsWith('ramo:') ? onde.slice(5) : null,
    patchId: onde.startsWith('patch:') ? onde.slice(6) : null,
    agenteId: s(l.agente_id),
    papel: s(l.papel) as PapelAutoria,
    numero: ou<number>(l.numero),
    em: n(l.ultimo_em),
  }
}

const paraVeredito = (l: Linha): VereditoPr => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  repositorio: s(l.repositorio),
  numero: n(l.numero),
  ramo: s(l.ramo),
  patchId: s(l.patch_id),
  sha: s(l.sha),
  verificadorId: s(l.verificador_id),
  verificador: s(l.verificador),
  aprovado: n(l.aprovado) === 1,
  motivo: s(l.motivo),
  auditoria: s(l.auditoria),
  prova: s(l.prova),
  em: n(l.em),
  valeAte: n(l.vale_ate),
})

const paraPedido = (l: Linha): PedidoVerificacao => ({
  id: s(l.id),
  workspaceId: s(l.workspace_id),
  repositorio: s(l.repositorio),
  numero: n(l.numero),
  ramo: s(l.ramo),
  patchId: s(l.patch_id),
  autorId: s(l.autor_id),
  verificadorId: ou<Id>(l.verificador_id),
  tarefaId: ou<Id>(l.tarefa_id),
  pessoaId: ou<Id>(l.pessoa_id),
  origemConversaId: ou<Id>(l.origem_conversa_id),
  origemTarefaId: ou<Id>(l.origem_tarefa_id),
  estado: s(l.estado) as EstadoPedidoVerificacao,
  criadoEm: n(l.criado_em),
  atualizadoEm: n(l.atualizado_em),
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
        `INSERT INTO pr_autoria (workspace_id, repositorio, onde, agente_id, papel, numero, primeiro_em, ultimo_em)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (repositorio, onde, agente_id, papel, workspace_id)
         DO UPDATE SET ultimo_em = excluded.ultimo_em, numero = coalesce(excluded.numero, numero)`,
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
      `SELECT * FROM pr_autoria WHERE repositorio = ? AND onde IN (${lugares.map(() => '?').join(', ')})
       ORDER BY primeiro_em`,
      repositorio.toLowerCase(),
      ...lugares,
    ).map(paraAutoria)
  }

  autoriaRecente(workspaceId: Id, desde: number): AutoriaPr[] {
    return this.todos(
      'SELECT * FROM pr_autoria WHERE workspace_id = ? AND ultimo_em >= ? ORDER BY primeiro_em LIMIT 2000',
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
      `INSERT INTO pr_vereditos (id, workspace_id, repositorio, numero, ramo, patch_id, sha, verificador_id, verificador,
        aprovado, motivo, auditoria, prova, em, vale_ate) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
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
    return paraVeredito(this.um('SELECT * FROM pr_vereditos WHERE id = ?', id) as Linha)
  }

  vereditosValidos(workspaceId: Id, repositorio: string, patchId: string, agora = Date.now()): VereditoPr[] {
    return this.todos(
      `SELECT * FROM pr_vereditos WHERE workspace_id = ? AND repositorio = ? AND patch_id = ? AND vale_ate > ?
       ORDER BY em, rowid`,
      workspaceId,
      repositorio.toLowerCase(),
      patchId,
      agora,
    ).map(paraVeredito)
  }

  vereditosRecentes(workspaceId: Id, desde: number): VereditoPr[] {
    return this.todos(
      'SELECT * FROM pr_vereditos WHERE workspace_id = ? AND em >= ? ORDER BY em DESC, rowid DESC LIMIT 500',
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
      `INSERT OR IGNORE INTO pr_pedidos_verificacao (id, workspace_id, repositorio, numero, ramo, patch_id, autor_id,
        verificador_id, pessoa_id, origem_conversa_id, origem_tarefa_id, estado, criado_em, atualizado_em)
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
    return paraPedido(this.um('SELECT * FROM pr_pedidos_verificacao WHERE id = ?', id) as Linha)
  }

  pedidoVerificacao(workspaceId: Id, repositorio: string, patchId: string): PedidoVerificacao | null {
    const l = this.um(
      'SELECT * FROM pr_pedidos_verificacao WHERE workspace_id = ? AND repositorio = ? AND patch_id = ?',
      workspaceId,
      repositorio.toLowerCase(),
      patchId,
    )
    return l ? paraPedido(l) : null
  }

  pedidosDoPr(workspaceId: Id, repositorio: string, numero: number): PedidoVerificacao[] {
    return this.todos(
      'SELECT * FROM pr_pedidos_verificacao WHERE workspace_id = ? AND repositorio = ? AND numero = ? ORDER BY criado_em',
      workspaceId,
      repositorio.toLowerCase(),
      numero,
    ).map(paraPedido)
  }

  ligaPedidoATarefa(id: Id, tarefaId: Id) {
    this.roda(
      'UPDATE pr_pedidos_verificacao SET tarefa_id = ?, atualizado_em = ? WHERE id = ?',
      tarefaId,
      Date.now(),
      id,
    )
  }

  marcaPedidoSemVeredito(id: Id) {
    return (
      this.roda(
        `UPDATE pr_pedidos_verificacao SET estado = 'sem_veredito', atualizado_em = ? WHERE id = ? AND estado = 'pedido'`,
        Date.now(),
        id,
      ).changes > 0
    )
  }

  respondePedidoVerificacao(workspaceId: Id, repositorio: string, patchId: string): PedidoVerificacao | null {
    const r = this.roda(
      `UPDATE pr_pedidos_verificacao SET estado = 'respondido', atualizado_em = ?
       WHERE workspace_id = ? AND repositorio = ? AND patch_id = ? AND estado <> 'respondido'`,
      Date.now(),
      workspaceId,
      repositorio.toLowerCase(),
      patchId,
    )
    return r.changes ? this.pedidoVerificacao(workspaceId, repositorio, patchId) : null
  }

  pedidosRecentes(workspaceId: Id, desde: number): PedidoVerificacao[] {
    return this.todos(
      'SELECT * FROM pr_pedidos_verificacao WHERE workspace_id = ? AND atualizado_em >= ? ORDER BY atualizado_em DESC LIMIT 500',
      workspaceId,
      desde,
    ).map(paraPedido)
  }
}
