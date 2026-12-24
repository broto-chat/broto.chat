import { ApiError } from '../../client/api'

export type LinePhase = 'normal' | 'refused' | 'reconnecting' | 'failed'

export function linePhase(
  m: { ligada: boolean; conectada: boolean; recusada?: boolean } | undefined,
  reconnecting: boolean,
  failed: boolean,
): LinePhase {
  if (!m) return 'normal'
  if (reconnecting) return 'reconnecting'
  if (!m.ligada || m.conectada) return 'normal'
  if (failed) return 'failed'
  return m.recusada ? 'refused' : 'normal'
}

const CLEAR_REASONS = [401, 403, 429, 507]

export function failureReason(x: unknown): string | null {
  if (!(x instanceof ApiError) || !CLEAR_REASONS.includes(x.status)) return null
  const reason = x.dados?.erro
  return typeof reason === 'string' && reason ? reason : null
}

export interface ReconnectSteps {
  newToken(machineId: string): Promise<string>
  exists(machineId: string): Promise<boolean>
  create(): Promise<{ machineId: string; token: string }>
  created(machineId: string): void
  connect(machineId: string, token: string): Promise<boolean>
}

export async function reconnect(machineId: string, steps: ReconnectSteps): Promise<void> {
  const access = await renew(machineId, steps)
  if (!(await steps.connect(access.machineId, access.token))) throw new Error('not connected')
}

async function renew(machineId: string, steps: ReconnectSteps) {
  try {
    return { machineId, token: await steps.newToken(machineId) }
  } catch (x) {
    if (!(x instanceof ApiError) || x.status !== 404 || (await steps.exists(machineId))) throw x
  }
  const fresh = await steps.create()
  steps.created(fresh.machineId)
  return fresh
}
