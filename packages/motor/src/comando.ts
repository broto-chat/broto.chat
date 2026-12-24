import { type CommandLimits, runWithLimits as roda } from '@broto/tipos/command'

export type { CommandResult as ResultadoComando } from '@broto/tipos/command'

export const LIMITES_COMANDO = { segundos: 60, maxSaidaKb: 256 }

export const rodaComLimites = (
  cmd: string[],
  opcoes: Parameters<typeof roda>[1],
  limites: CommandLimits = LIMITES_COMANDO,
) => roda(cmd, opcoes, limites)

export function avisoDeEstouro(estouro: 'tempo' | 'saida', limites: CommandLimits) {
  return estouro === 'tempo'
    ? `[comando encerrado: passou de ${limites.segundos} s]`
    : `[command ended: output exceeded ${limites.maxSaidaKb} KB]`
}
