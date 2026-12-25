import type { Machine } from '@broto/types'

type Seen = { estado: Machine['estado']; sistema: { tela?: unknown } | null | undefined }

export function computerView(machine: Seen | undefined): 'none' | 'off' | 'noScreen' | 'screen' {
  if (!machine) return 'none'
  if (machine.estado !== 'connected') return 'off'
  return machine.sistema?.tela ? 'screen' : 'noScreen'
}
