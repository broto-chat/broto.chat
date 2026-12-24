import { MACHINE_REFUSED_EXIT_CODE } from '@broto/types'

export const RESTART_WAIT_MS = 10_000

export function afterExit(code: number | null): { refused: boolean; restartInMs: number | null } {
  const refused = code === MACHINE_REFUSED_EXIT_CODE
  return { refused, restartInMs: refused ? null : RESTART_WAIT_MS }
}

const OPTIONAL_PERMISSIONS = ['disco', 'microfone']

export function needsYou(
  permissions: { id: string; estado: string }[],
  inUse: boolean,
  machinesHere: { ligada: boolean; recusada?: boolean }[],
): number {
  if (!inUse) return 0
  const missing = permissions.filter((p) => p.estado === 'nao' && !OPTIONAL_PERMISSIONS.includes(p.id))
  return missing.length + machinesHere.filter((m) => m.ligada && m.recusada).length
}
