import type { Id, MacPermission, Notice, Order } from '@broto/types'

const NOTICE_EVERY_MS = 60_000

export const commandOf = (o: Order) => ('acao' in o ? `${o.tipo} ${o.acao}` : o.tipo)

export class PermissionNotices {
  private noticedAt = new Map<string, number>()

  notice(machineId: Id, o: Order, permissao: MacPermission, now = Date.now()): Notice | null {
    if (!('agente' in o)) return null
    const key = `${machineId}:${permissao}`
    const last = this.noticedAt.get(key)
    if (last !== undefined && now - last < NOTICE_EVERY_MS) return null
    this.noticedAt.set(key, now)
    return {
      tipo: 'permissao_maquina',
      maquinaId: machineId,
      agenteId: o.agente,
      permissao,
      comando: commandOf(o),
      em: now,
    }
  }
}
