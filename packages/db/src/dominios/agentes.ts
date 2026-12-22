import { ACESSOS_PADRAO, type Agente, type EstadoAgente, type Id } from '@broto/tipos'
import { BaseBanco } from '../base'
import { novoId, paraAgente } from '../linhas'

export class Agentes extends BaseBanco {
  criaAgente(
    workspaceId: Id,
    d: Pick<Agente, 'nome' | 'funcao' | 'cor' | 'instrucoes' | 'provedor' | 'modelo'> &
      Partial<
        Pick<
          Agente,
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
  ): Agente {
    const id = novoId()
    const agora = Date.now()
    this.roda(
      `INSERT INTO agents (id, workspace_id, name, job_title, color, instructions, provider, model, effort, access,
        state, state_since, owner_id, created_at, fallback, expression, department_id, created_by, hat)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'parado', ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      workspaceId,
      d.nome.trim(),
      d.funcao.trim(),
      d.cor,
      d.instrucoes,
      d.provedor,
      d.modelo,
      d.esforco ?? 'medio',
      JSON.stringify({ ...ACESSOS_PADRAO, ...d.acessos }),
      agora,
      d.responsavelId ?? null,
      agora,
      d.reserva ? JSON.stringify(d.reserva) : null,
      d.expressao ?? 'neutre',
      d.setorId ?? null,
      d.criadoPor ?? d.responsavelId ?? null,
      d.chapeu ?? 'nenhum',
    )
    return this.agente(id) as Agente
  }

  agente(id: Id): Agente | null {
    const l = this.um('SELECT * FROM agents WHERE id = ?', id)
    return l ? paraAgente(l) : null
  }

  agentes(workspaceId: Id, incluiArquivados = false): Agente[] {
    return this.todos(
      `SELECT * FROM agents WHERE workspace_id = ? ${incluiArquivados ? '' : 'AND archived = 0'} ORDER BY created_at`,
      workspaceId,
    ).map(paraAgente)
  }

  agentePorNome(workspaceId: Id, nome: string): Agente | null {
    const l = this.um(
      'SELECT * FROM agents WHERE workspace_id = ? AND lower(name) = lower(?) AND archived = 0',
      workspaceId,
      nome,
    )
    return l ? paraAgente(l) : null
  }

  atualizaAgente(id: Id, d: Partial<Omit<Agente, 'id' | 'workspaceId' | 'criadoEm'>>): Agente | null {
    const colunas: Record<string, string> = {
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
    const sets: string[] = []
    const vals: unknown[] = []
    for (const [k, v] of Object.entries(d)) {
      const c = colunas[k]
      if (!c || v === undefined) continue
      sets.push(`${c} = ?`)
      vals.push(
        typeof v === 'object' && v !== null ? JSON.stringify(v) : typeof v === 'boolean' ? Number(v) : v,
      )
    }
    if (sets.length) this.roda(`UPDATE agents SET ${sets.join(', ')} WHERE id = ?`, ...vals, id)
    return this.agente(id)
  }

  defineEstado(id: Id, estado: EstadoAgente, atividade = '') {
    this.roda(
      'UPDATE agents SET state = ?, state_since = ?, activity = ? WHERE id = ?',
      estado,
      Date.now(),
      atividade,
      id,
    )
    return this.agente(id)
  }
}
