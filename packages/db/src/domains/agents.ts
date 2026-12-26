import {
  type Agent,
  type AgentState,
  type AutonomyPolicy,
  DEFAULT_ACCESSES,
  englishAccesses,
  englishToolList,
  type Id,
  policyOf,
} from '@broto/types'
import { BaseDatabase } from '../base'
import { newId, toAgent } from '../lines'

export class Agents extends BaseDatabase {
  createAgent(
    workspaceId: Id,
    d: Pick<Agent, 'nome' | 'funcao' | 'cor' | 'instrucoes' | 'provedor' | 'modelo'> &
      Partial<
        Pick<
          Agent,
          | 'expressao'
          | 'esforco'
          | 'acessos'
          | 'responsavelId'
          | 'reserva'
          | 'setorId'
          | 'criadoPor'
          | 'chapeu'
        >
      >,
  ): Agent {
    const id = newId()
    const now = Date.now()
    this.exec(
      `INSERT INTO agents (id, workspace_id, name, job_title, color, instructions, provider, model, effort, access,
        state, state_since, owner_id, created_at, fallback, expression, department_id, created_by, hat)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'idle', ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      workspaceId,
      d.nome.trim(),
      d.funcao.trim(),
      d.cor,
      d.instrucoes,
      d.provedor,
      d.modelo,
      d.esforco ?? 'medium',
      JSON.stringify({ ...DEFAULT_ACCESSES, ...englishAccesses(d.acessos ?? {}) }),
      now,
      d.responsavelId ?? null,
      now,
      d.reserva ? JSON.stringify(d.reserva) : null,
      d.expressao ?? 'neutre',
      d.setorId ?? null,
      d.criadoPor ?? d.responsavelId ?? null,
      d.chapeu ?? 'nenhum',
    )
    return this.agent(id) as Agent
  }

  agent(id: Id): Agent | null {
    const l = this.um('SELECT * FROM agents WHERE id = ?', id)
    return l ? toAgent(l) : null
  }

  agents(workspaceId: Id, includeArchived = false): Agent[] {
    return this.all(
      `SELECT * FROM agents WHERE workspace_id = ? ${includeArchived ? '' : 'AND archived = 0'} ORDER BY created_at`,
      workspaceId,
    ).map(toAgent)
  }

  agentByName(workspaceId: Id, name: string): Agent | null {
    const l = this.um(
      'SELECT * FROM agents WHERE workspace_id = ? AND lower(name) = lower(?) AND archived = 0',
      workspaceId,
      name,
    )
    return l ? toAgent(l) : null
  }

  updateAgent(id: Id, d: Partial<Omit<Agent, 'id' | 'workspaceId' | 'criadoEm'>>): Agent | null {
    const columns: Record<string, string> = {
      nome: 'name',
      funcao: 'job_title',
      cor: 'color',
      expressao: 'expression',
      chapeu: 'hat',
      instrucoes: 'instructions',
      provedor: 'provider',
      modelo: 'model',
      esforco: 'effort',
      reserva: 'fallback',
      acessos: 'access',
      sempreAprovado: 'always_approved',
      autonomia: 'autonomy',
      estado: 'state',
      estadoDesde: 'state_since',
      atividade: 'activity',
      responsavelId: 'owner_id',
      setorId: 'department_id',
      respondeA: 'replies_to',
      quemFala: 'who_speaks',
      maquinaId: 'machine_id',
      pausado: 'paused',
      somenteLocal: 'local_only',
      modeloReserva: 'fallback_model',
      contaIaId: 'ai_account_id',
      politicaTroca: 'switch_policy',
      limiteMensal: 'monthly_limit',
      limiteExecucoes: 'run_limit',
      sitesLiberados: 'allowed_sites',
      arquivado: 'archived',
    }
    const english: Record<string, (v: unknown) => unknown> = {
      acessos: (v) => englishAccesses(v),
      sempreAprovado: (v) => englishToolList(v as string[]),
      autonomia: (v) => policyOf(v as Partial<AutonomyPolicy>),
    }
    const sets: string[] = []
    const values: unknown[] = []
    for (const [k, given] of Object.entries(d)) {
      const c = columns[k]
      if (!c || given === undefined) continue
      const v = english[k]?.(given) ?? given
      sets.push(`${c} = ?`)
      values.push(
        typeof v === 'object' && v !== null ? JSON.stringify(v) : typeof v === 'boolean' ? Number(v) : v,
      )
    }
    if (sets.length) this.exec(`UPDATE agents SET ${sets.join(', ')} WHERE id = ?`, ...values, id)
    return this.agent(id)
  }

  setState(id: Id, state: AgentState, activity = '') {
    this.exec(
      'UPDATE agents SET state = ?, state_since = ?, activity = ? WHERE id = ?',
      state,
      Date.now(),
      activity,
      id,
    )
    return this.agent(id)
  }
}
