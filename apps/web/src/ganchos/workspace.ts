import { api, type Conta } from '../cliente/api'
import type { ConviteAberto } from '../cliente/respostas'
import { vai } from '../cliente/rota'
import { abreWorkspace, fechaWorkspace, muda } from '../cliente/store'
import { useSincroniza } from './interno'

export function useWorkspaceDaRota(
  conta: Conta | null,
  ws: string | null,
  token: string | null,
  convite: ConviteAberto | undefined,
) {
  useSincroniza(() => {
    if (!conta?.pessoa) return
    if (token) {
      if (!convite) return
      api
        .aceitaConvite(token)
        .then((r) => {
          muda(() => ({ conta: { ...conta, workspaces: r.workspaces } }))
          vai(`/w/${r.workspaceId}`, true)
        })
        .catch(() => vai('/', true))
      return
    }
    if (!ws) {
      const primeiro = conta.workspaces?.[0]
      if (primeiro) vai(`/w/${primeiro.id}`, true)
      return
    }
    abreWorkspace(ws).catch(() => {
      fechaWorkspace()
      vai('/', true)
    })
  }, [conta, ws, token, convite])
}
