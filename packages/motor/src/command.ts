import { type CommandLimits, runWithLimits as roda } from '@broto/tipos/command'

export type { CommandResult as ResultadoComando } from '@broto/tipos/command'

export const COMMAND_LIMITS = { segundos: 60, maxSaidaKb: 256 }

export const runWithLimits = (
  cmd: string[],
  options: Parameters<typeof roda>[1],
  limits: CommandLimits = COMMAND_LIMITS,
) => roda(cmd, options, limits)

export function overflowNotice(overflow: 'tempo' | 'saida', limits: CommandLimits) {
  return overflow === 'tempo'
    ? `[comando encerrado: passou de ${limits.segundos} s]`
    : `[command ended: output exceeded ${limits.maxSaidaKb} KB]`
}
