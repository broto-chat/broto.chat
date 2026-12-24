import type { Delegacao, ErroContaIa, EstadoExecucao, Execucao, Id } from '@broto/tipos'
import { BaseBanco } from '../base'
import { json, novoId, ou, paraDelegacao, paraExecucao } from '../linhas'

export class Execucoes extends BaseBanco {
  criaExecucao(
    d: Pick<Execucao, 'workspaceId' | 'agenteId' | 'pedido'> &
      Partial<
        Pick<
          Execucao,
          'conversaId' | 'threadId' | 'tarefaId' | 'rotinaId' | 'titulo' | 'pessoaId' | 'segundoPlano'
        >
      >,
  ): Execucao {
    const id = novoId()
    const agora = Date.now()
    const pessoaId =
      d.pessoaId ??
      (this.um('SELECT owner_id FROM agents WHERE id = ?', d.agenteId)?.owner_id as Id | null) ??
      null
    const cerebro = this.um('SELECT provider, model FROM agents WHERE id = ?', d.agenteId)
    this.roda(
      `INSERT INTO runs (id, workspace_id, agent_id, conversation_id, thread_id, task_id, routine_id, request, title, state, created_at, updated_at, person_id, provider, model, background)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'queued', ?, ?, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      d.agenteId,
      d.conversaId ?? null,
      d.threadId ?? null,
      d.tarefaId ?? null,
      d.rotinaId ?? null,
      d.pedido,
      d.titulo ?? d.pedido.slice(0, 80),
      agora,
      agora,
      pessoaId,
      ou(cerebro?.provider),
      ou(cerebro?.model),
      d.segundoPlano ? 1 : 0,
    )
    return this.execucao(id) as Execucao
  }

  execucao(id: Id): Execucao | null {
    const l = this.um('SELECT * FROM runs WHERE id = ?', id)
    return l ? paraExecucao(l) : null
  }

  historico<T>(id: Id): T[] {
    return json<T[]>(this.um('SELECT history FROM runs WHERE id = ?', id)?.history, [])
  }

  atualizaExecucao(
    id: Id,
    d: Partial<
      Pick<
        Execucao,
        | 'estado'
        | 'passos'
        | 'titulo'
        | 'erro'
        | 'delegacaoId'
        | 'tentativas'
        | 'tentarEm'
        | 'contaId'
        | 'provedor'
        | 'modelo'
      >
    > & {
      erroConta?: ErroContaIa | null
      historico?: unknown[]
      tokens?: { entrada: number; saida: number }
    },
  ) {
    const e = this.execucao(id)
    if (!e) return null
    const erroConta = d.erroConta === undefined ? e.erroConta : d.erroConta
    this.roda(
      `UPDATE runs SET state = ?, steps = ?, title = ?, error = ?, account_error = ?, delegation_id = ?, attempts = ?, retry_at = ?,
        account_id = ?, provider = ?, model = ?, history = coalesce(?, history),
        input_tokens = input_tokens + ?, output_tokens = output_tokens + ?, updated_at = ? WHERE id = ?`,
      d.estado ?? e.estado,
      JSON.stringify(d.passos ?? e.passos),
      d.titulo ?? e.titulo,
      d.erro === undefined ? e.erro : d.erro,
      erroConta ? JSON.stringify(erroConta) : null,
      d.delegacaoId === undefined ? e.delegacaoId : d.delegacaoId,
      d.tentativas ?? e.tentativas,
      d.tentarEm === undefined ? e.tentarEm : d.tentarEm,
      d.contaId === undefined ? e.contaId : d.contaId,
      d.provedor === undefined ? e.provedor : d.provedor,
      d.modelo === undefined ? e.modelo : d.modelo,
      d.historico ? JSON.stringify(d.historico) : null,
      d.tokens?.entrada ?? 0,
      d.tokens?.saida ?? 0,
      Date.now(),
      id,
    )
    return this.execucao(id)
  }

  execucoes(
    workspaceId: Id,
    filtro: { estados?: EstadoExecucao[]; agenteId?: Id; rotinaId?: Id; limite?: number } = {},
  ): Execucao[] {
    const cond = ['workspace_id = ?']
    const p: unknown[] = [workspaceId]
    if (filtro.rotinaId) {
      cond.push('routine_id = ?')
      p.push(filtro.rotinaId)
    }
    if (filtro.estados?.length) {
      cond.push(`state IN (${filtro.estados.map(() => '?').join(', ')})`)
      p.push(...filtro.estados)
    }
    if (filtro.agenteId) {
      cond.push('agent_id = ?')
      p.push(filtro.agenteId)
    }
    return this.todos(
      `SELECT * FROM runs WHERE ${cond.join(' AND ')} ORDER BY created_at DESC LIMIT ?`,
      ...p,
      filtro.limite ?? 50,
    ).map(paraExecucao)
  }

  proximaNaFila(): Execucao | null {
    const l = this.um(
      `SELECT * FROM runs e WHERE e.state = 'queued' AND (e.retry_at IS NULL OR e.retry_at <= ?)
         AND NOT EXISTS (SELECT 1 FROM runs o WHERE o.agent_id = e.agent_id AND o.state = 'running')
       ORDER BY e.created_at LIMIT 1`,
      Date.now(),
    )
    return l ? paraExecucao(l) : null
  }

  criaDelegacao(
    d: Pick<
      Delegacao,
      | 'workspaceId'
      | 'deAgenteId'
      | 'paraAgenteId'
      | 'origemExecucaoId'
      | 'chamadaId'
      | 'conversaId'
      | 'pedido'
      | 'contexto'
      | 'espera'
      | 'profundidade'
      | 'cadeia'
      | 'prazoEm'
    >,
  ): Delegacao {
    const id = novoId()
    const agora = Date.now()
    this.roda(
      `INSERT INTO delegations (id, workspace_id, from_agent_id, to_agent_id, source_run_id, call_id, conversation_id,
        request, context, wait, state, depth, chain, deadline_at, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'sent', ?, ?, ?, ?, ?)`,
      id,
      d.workspaceId,
      d.deAgenteId,
      d.paraAgenteId,
      d.origemExecucaoId,
      d.chamadaId,
      d.conversaId,
      d.pedido,
      d.contexto,
      Number(d.espera),
      d.profundidade,
      JSON.stringify(d.cadeia),
      d.prazoEm,
      agora,
      agora,
    )
    return this.delegacao(id) as Delegacao
  }

  delegacao(id: Id): Delegacao | null {
    const l = this.um('SELECT * FROM delegations WHERE id = ?', id)
    return l ? paraDelegacao(l) : null
  }

  delegacoesDaOrigem(execucaoId: Id): Delegacao[] {
    return this.todos(
      'SELECT * FROM delegations WHERE source_run_id = ? ORDER BY created_at',
      execucaoId,
    ).map(paraDelegacao)
  }

  delegacoes(workspaceId: Id, opcoes: { abertas?: boolean; limite?: number } = {}): Delegacao[] {
    return this.todos(
      `SELECT * FROM delegations WHERE workspace_id = ? ${
        opcoes.abertas ? "AND state IN ('sent', 'working', 'needs_info')" : ''
      } ORDER BY created_at DESC LIMIT ?`,
      workspaceId,
      opcoes.limite ?? 200,
    ).map(paraDelegacao)
  }

  delegacoesVencidas(t = Date.now()): Delegacao[] {
    return this.todos(
      `SELECT * FROM delegations WHERE state IN ('sent', 'working', 'needs_info') AND deadline_at <= ?`,
      t,
    ).map(paraDelegacao)
  }

  atualizaDelegacao(
    id: Id,
    d: Partial<Pick<Delegacao, 'estado' | 'resultado' | 'erro' | 'execucaoId' | 'prazoEm'>>,
  ): Delegacao | null {
    const atual = this.delegacao(id)
    if (!atual) return null
    const v = { ...atual, ...d }
    this.roda(
      'UPDATE delegations SET state = ?, result = ?, error = ?, run_id = ?, deadline_at = ?, updated_at = ? WHERE id = ?',
      v.estado,
      v.resultado,
      v.erro,
      v.execucaoId,
      v.prazoEm,
      Date.now(),
      id,
    )
    return this.delegacao(id)
  }
}
