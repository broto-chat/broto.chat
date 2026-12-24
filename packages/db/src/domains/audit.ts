import type { BrotoEvent, EventLauncher, Id } from '@broto/types'
import { BaseDatabase } from '../base'
import type { Db } from '../index'
import { newId, toEvent } from '../lines'

export class Audit extends BaseDatabase {
  protected launcherOf(
    this: Db,
    d: Pick<BrotoEvent, 'workspaceId' | 'tipo' | 'atorTipo' | 'atorId' | 'dados'>,
  ): {
    iniciador: EventLauncher
    iniciadorId: Id | null
  } {
    if (d.atorTipo === 'person') return { iniciador: 'person', iniciadorId: d.atorId }
    if (d.tipo.startsWith('memoria.')) return { iniciador: 'memory', iniciadorId: d.atorId }
    const ws = d.workspaceId
    const xData = typeof d.dados.execucaoId === 'string' ? this.getRun(d.dados.execucaoId) : null
    const x = xData && xData.workspaceId === ws ? xData : null
    const wsDelegation = (id: unknown) => {
      const l = typeof id === 'string' ? this.delegation(id) : null
      return l && l.workspaceId === ws ? l.id : null
    }
    const wsRoutine = (id: unknown) => {
      const l = typeof id === 'string' ? this.routine(id) : null
      return l && l.workspaceId === ws ? l.id : null
    }
    if (x) {
      const dl = wsDelegation(x.delegacaoId)
      if (dl) return { iniciador: 'handoff', iniciadorId: dl }
      const rt = wsRoutine(x.rotinaId)
      if (rt) return { iniciador: 'routine', iniciadorId: rt }
      if (x.pessoaId) return { iniciador: 'person', iniciadorId: x.pessoaId }
    }
    const dl = wsDelegation(d.dados.delegacaoId)
    if (dl) return { iniciador: 'handoff', iniciadorId: dl }
    const rt = wsRoutine(d.dados.rotinaId)
    if (rt) return { iniciador: 'routine', iniciadorId: rt }
    if (d.atorTipo === 'system') return { iniciador: 'system', iniciadorId: null }
    return { iniciador: 'unrecorded', iniciadorId: null }
  }

  register(this: Db, d: Omit<BrotoEvent, 'id' | 'criadoEm' | 'iniciador' | 'iniciadorId'>): BrotoEvent {
    const e: BrotoEvent = { ...d, ...this.launcherOf(d), id: newId(), criadoEm: Date.now() }
    this.exec(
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

  events(
    workspaceId: Id,
    limit = 100,
    f: {
      desde?: number
      ate?: number
      atorId?: Id
      tipo?: string
      dado?: [string, string]
      iniciadores?: readonly EventLauncher[]
    } = {},
  ): BrotoEvent[] {
    const where = ['workspace_id = ?']
    const values: unknown[] = [workspaceId]
    if (f.desde) {
      where.push('created_at >= ?')
      values.push(f.desde)
    }
    if (f.ate) {
      where.push('created_at < ?')
      values.push(f.ate)
    }
    if (f.atorId) {
      where.push('actor_id = ?')
      values.push(f.atorId)
    }
    if (f.iniciadores?.length) {
      where.push(`initiator IN (${f.iniciadores.map(() => '?').join(',')})`)
      values.push(...f.iniciadores)
    }
    if (f.tipo) {
      where.push('type LIKE ?')
      values.push(`${f.tipo}%`)
    }
    if (f.dado) {
      where.push(`json_extract(data, '$.' || ?) = ?`)
      values.push(f.dado[0], f.dado[1])
    }
    return this.all(
      `SELECT * FROM events WHERE ${where.join(' AND ')} ORDER BY created_at DESC LIMIT ?`,
      ...values,
      limit,
    ).map(toEvent)
  }
}
