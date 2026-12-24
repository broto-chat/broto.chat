import type { BrotoEvent, EventLauncher, Id } from '@broto/tipos'
import { BaseBanco } from '../base'
import type { Banco } from '../index'
import { novoId, paraEvento } from '../linhas'

export class Auditoria extends BaseBanco {
  protected iniciadorDe(
    this: Banco,
    d: Pick<BrotoEvent, 'workspaceId' | 'tipo' | 'atorTipo' | 'atorId' | 'dados'>,
  ): {
    iniciador: EventLauncher
    iniciadorId: Id | null
  } {
    if (d.atorTipo === 'person') return { iniciador: 'person', iniciadorId: d.atorId }
    if (d.tipo.startsWith('memoria.')) return { iniciador: 'memory', iniciadorId: d.atorId }
    const ws = d.workspaceId
    const xDado = typeof d.dados.execucaoId === 'string' ? this.execucao(d.dados.execucaoId) : null
    const x = xDado && xDado.workspaceId === ws ? xDado : null
    const delegacaoDoWs = (id: unknown) => {
      const l = typeof id === 'string' ? this.delegacao(id) : null
      return l && l.workspaceId === ws ? l.id : null
    }
    const rotinaDoWs = (id: unknown) => {
      const l = typeof id === 'string' ? this.rotina(id) : null
      return l && l.workspaceId === ws ? l.id : null
    }
    if (x) {
      const dl = delegacaoDoWs(x.delegacaoId)
      if (dl) return { iniciador: 'handoff', iniciadorId: dl }
      const rt = rotinaDoWs(x.rotinaId)
      if (rt) return { iniciador: 'routine', iniciadorId: rt }
      if (x.pessoaId) return { iniciador: 'person', iniciadorId: x.pessoaId }
    }
    const dl = delegacaoDoWs(d.dados.delegacaoId)
    if (dl) return { iniciador: 'handoff', iniciadorId: dl }
    const rt = rotinaDoWs(d.dados.rotinaId)
    if (rt) return { iniciador: 'routine', iniciadorId: rt }
    if (d.atorTipo === 'system') return { iniciador: 'system', iniciadorId: null }
    return { iniciador: 'unrecorded', iniciadorId: null }
  }

  registra(this: Banco, d: Omit<BrotoEvent, 'id' | 'criadoEm' | 'iniciador' | 'iniciadorId'>): BrotoEvent {
    const e: BrotoEvent = { ...d, ...this.iniciadorDe(d), id: novoId(), criadoEm: Date.now() }
    this.roda(
      `INSERT INTO events (id, workspace_id, type, actor_type, actor_id, summary, data, created_at, initiator, initiator_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      e.id,
      e.workspaceId,
      e.tipo,
      e.atorTipo,
      e.atorId,
      e.resumo,
      JSON.stringify(e.dados),
      e.criadoEm,
      e.iniciador,
      e.iniciadorId,
    )
    return e
  }

  eventos(
    workspaceId: Id,
    limite = 100,
    f: {
      desde?: number
      ate?: number
      atorId?: Id
      tipo?: string
      dado?: [string, string]
      iniciadores?: readonly EventLauncher[]
    } = {},
  ): BrotoEvent[] {
    const onde = ['workspace_id = ?']
    const vals: unknown[] = [workspaceId]
    if (f.desde) {
      onde.push('created_at >= ?')
      vals.push(f.desde)
    }
    if (f.ate) {
      onde.push('created_at < ?')
      vals.push(f.ate)
    }
    if (f.atorId) {
      onde.push('actor_id = ?')
      vals.push(f.atorId)
    }
    if (f.iniciadores?.length) {
      onde.push(`initiator IN (${f.iniciadores.map(() => '?').join(',')})`)
      vals.push(...f.iniciadores)
    }
    if (f.tipo) {
      onde.push('type LIKE ?')
      vals.push(`${f.tipo}%`)
    }
    if (f.dado) {
      onde.push(`json_extract(data, '$.' || ?) = ?`)
      vals.push(f.dado[0], f.dado[1])
    }
    return this.todos(
      `SELECT * FROM events WHERE ${onde.join(' AND ')} ORDER BY created_at DESC LIMIT ?`,
      ...vals,
      limite,
    ).map(paraEvento)
  }
}
