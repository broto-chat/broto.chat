import { type Account, api } from '../cliente/api'
import type { OpenInvite } from '../cliente/responses'
import { go } from '../cliente/route'
import { change, closeWorkspace, openWorkspace } from '../cliente/store'
import { useSync } from './internal'

export function useRouteWorkspace(
  account: Account | null,
  ws: string | null,
  token: string | null,
  invite: OpenInvite | undefined,
) {
  useSync(() => {
    if (!account?.pessoa) return
    if (token) {
      if (!invite) return
      api
        .aceitaConvite(token)
        .then((r) => {
          change(() => ({ conta: { ...account, workspaces: r.workspaces } }))
          go(`/w/${r.workspaceId}`, true)
        })
        .catch(() => go('/', true))
      return
    }
    if (!ws) {
      const first = account.workspaces?.[0]
      if (first) go(`/w/${first.id}`, true)
      return
    }
    openWorkspace(ws).catch(() => {
      closeWorkspace()
      go('/', true)
    })
  }, [account, ws, token, invite])
}
