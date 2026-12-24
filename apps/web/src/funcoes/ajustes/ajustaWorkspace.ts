import type { WorkspaceSettings } from '@broto/types'
import { api } from '../../cliente/api'
import { reload, useEstado } from '../../cliente/store'
import { noticesNotify } from '../../primitivas/Notices'

type Mudanca = { nome?: string; ajustes?: Partial<WorkspaceSettings> }

export function useAjustaWorkspace(aoErro: (m: string) => void) {
  const ws = useEstado((e) => e.ws) as string
  return async (d: Mudanca, texto?: string, antes?: Mudanca) => {
    aoErro('')
    try {
      await api.ajusta(ws, d)
      await reload()
      if (texto)
        noticesNotify(
          texto,
          antes
            ? {
                desfazer: async () => {
                  await api.ajusta(ws, antes)
                  await reload()
                },
              }
            : {},
        )
    } catch (e) {
      aoErro((e as Error).message)
    }
  }
}
