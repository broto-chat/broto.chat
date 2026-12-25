import type { WorkspaceSettings } from '@broto/types'
import { api } from '../../client/api'
import { reload, useAppState } from '../../client/store'
import { noticesNotify } from '../../primitives/Notices'

type Change = { nome?: string; ajustes?: Partial<WorkspaceSettings> }

export function useAdjustWorkspace(onError: (m: string) => void) {
  const ws = useAppState((e) => e.ws) as string
  return async (d: Change, text?: string, before?: Change) => {
    onError('')
    try {
      await api.ajusta(ws, d)
      await reload()
      if (text)
        noticesNotify(
          text,
          before
            ? {
                desfazer: async () => {
                  await api.ajusta(ws, before)
                  await reload()
                },
              }
            : {},
        )
      return true
    } catch (e) {
      onError((e as Error).message)
      return false
    }
  }
}
