import { type Account, api } from '../cliente/api'
import type { OpenInvite } from '../cliente/responses'
import { go } from '../cliente/route'
import { change, closeWorkspace, openWorkspace } from '../cliente/store'
import { useSincroniza } from './interno'

export function useWorkspaceDaRota(
  conta: Account | null,
  ws: string | null,
  token: string | null,
  convite: OpenInvite | undefined,
) {
  useSincroniza(() => {
    if (!conta?.pessoa) return
    if (token) {
      if (!convite) return
      api
        .aceitaConvite(token)
        .then((r) => {
          change(() => ({ conta: { ...conta, workspaces: r.workspaces } }))
          go(`/w/${r.workspaceId}`, true)
        })
        .catch(() => go('/', true))
      return
    }
    if (!ws) {
      const primeiro = conta.workspaces?.[0]
      if (primeiro) go(`/w/${primeiro.id}`, true)
      return
    }
    openWorkspace(ws).catch(() => {
      closeWorkspace()
      go('/', true)
    })
  }, [conta, ws, token, convite])
}
