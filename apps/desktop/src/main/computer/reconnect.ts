import { MACHINE_REFUSED_EXIT_CODE } from '@broto/types'

export const RESTART_WAIT_MS = 10_000

export function afterExit(code: number | null): { refused: boolean; restartInMs: number | null } {
  const refused = code === MACHINE_REFUSED_EXIT_CODE
  return { refused, restartInMs: refused ? null : RESTART_WAIT_MS }
}
