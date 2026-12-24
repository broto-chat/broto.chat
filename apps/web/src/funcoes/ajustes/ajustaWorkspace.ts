import type { WorkspaceSettings } from '@broto/types'
import { api } from '../../cliente/api'
import { recarrega, useEstado } from '../../cliente/store'
import { avisa } from '../../primitivas/Avisos'

type Mudanca = { nome?: string; ajustes?: Partial<WorkspaceSettings> }

export function useAjustaWorkspace(aoErro: (m: string) => void) {
  const ws = useEstado((e) => e.ws) as string
  return async (d: Mudanca, texto?: string, antes?: Mudanca) => {
    aoErro('')
    try {
      await api.ajusta(ws, d)
      await recarrega()
      if (texto)
        avisa(
          texto,
          antes
            ? {
                desfazer: async () => {
                  await api.ajusta(ws, antes)
                  await recarrega()
                },
              }
            : {},
        )
    } catch (e) {
      aoErro((e as Error).message)
    }
  }
}
